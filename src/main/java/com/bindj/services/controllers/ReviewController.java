package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.entities.ServiceReview;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.repositories.ServiceListingRepository;
import com.bindj.services.repositories.ServiceReviewRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/reviews")
@Tag(name = "Avis & Notes", description = "Système d'évaluation 1 à 5 étoiles après réalisation d'un service")
public class ReviewController {

    private final ServiceReviewRepository reviewRepository;
    private final ServiceListingRepository serviceRepository;
    private final AppUserRepository userRepository;

    public ReviewController(
            ServiceReviewRepository reviewRepository,
            ServiceListingRepository serviceRepository,
            AppUserRepository userRepository
    ) {
        this.reviewRepository = reviewRepository;
        this.serviceRepository = serviceRepository;
        this.userRepository = userRepository;
    }

    public record CreateReviewRequest(int rating, String comment) {}

    public record ReviewDto(
            Long id,
            Long serviceId,
            String serviceTitle,
            String authorUsername,
            String authorDisplayName,
            String providerUsername,
            int rating,
            String comment,
            Instant createdAt
    ) {
        public static ReviewDto from(ServiceReview r) {
            return new ReviewDto(
                    r.getId(),
                    r.getServiceListing().getId(),
                    r.getServiceListing().getTitle(),
                    r.getAuthor().getUsername(),
                    r.getAuthor().getDisplayName(),
                    r.getProvider().getUsername(),
                    r.getRating(),
                    r.getComment(),
                    r.getCreatedAt()
            );
        }
    }

    public record ProviderReviewsDto(
            String providerUsername,
            String providerDisplayName,
            Double averageRating,
            long reviewCount,
            List<ReviewDto> reviews
    ) {}

    @GetMapping("/provider/{username}")
    @Operation(summary = "Récupérer la note moyenne et tous les avis d'un prestataire (public)")
    public ProviderReviewsDto providerReviews(@PathVariable String username) {
        AppUser provider = userRepository.findByUsernameIgnoreCase(username.trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Prestataire introuvable."));

        Double avg = reviewRepository.findAverageRatingByProviderId(provider.getId());
        long count = reviewRepository.countByProviderId(provider.getId());
        List<ReviewDto> list = reviewRepository.findByProviderIdOrderByCreatedAtDesc(provider.getId())
                .stream()
                .map(ReviewDto::from)
                .toList();

        return new ProviderReviewsDto(
                provider.getUsername(),
                provider.getDisplayName(),
                avg != null ? Math.round(avg * 10.0) / 10.0 : null,
                count,
                list
        );
    }

    @GetMapping("/service/{serviceId}")
    @Operation(summary = "Récupérer l'avis laissé sur un service précis (public)")
    public List<ReviewDto> serviceReviews(@PathVariable Long serviceId) {
        return reviewRepository.findByServiceListingId(serviceId)
                .map(r -> List.of(ReviewDto.from(r)))
                .orElse(List.of());
    }

    @PostMapping("/service/{serviceId}")
    @ResponseStatus(HttpStatus.CREATED)
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Laisser une note (1 à 5 ★) et un commentaire sur un service terminé")
    public ReviewDto createReview(
            @PathVariable Long serviceId,
            @RequestBody CreateReviewRequest req,
            Authentication authentication
    ) {
        AppUser author = (AppUser) authentication.getPrincipal();
        if (!author.isEmailVerified()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Veuillez valider votre adresse email avant de publier un avis."
            );
        }
        ServiceListing listing = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        if (listing.getStatus() != ServiceStatus.COMPLETED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous ne pouvez noter un service qu'une fois marqué terminé.");
        }

        boolean isAdmin = author.getRole() == Role.ADMIN;
        boolean isClient = listing.getClient() != null && listing.getClient().getId().equals(author.getId());
        if (!isAdmin && !isClient) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Seul le client ayant bénéficié de ce service peut laisser un avis.");
        }

        if (reviewRepository.existsByServiceListingId(serviceId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Un avis a déjà été déposé pour ce service.");
        }

        if (req.rating() < 1 || req.rating() > 5) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La note doit être comprise entre 1 et 5 étoiles.");
        }

        String comment = req.comment() == null ? "" : req.comment().trim();
        if (comment.length() > 1000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le commentaire ne doit pas dépasser 1000 caractères.");
        }

        ServiceReview review = new ServiceReview(listing, author, listing.getPublisher(), req.rating(), comment);
        return ReviewDto.from(reviewRepository.save(review));
    }
}
