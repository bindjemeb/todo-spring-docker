package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.entities.ServicePhoto;
import com.bindj.services.enums.DeliveryMode;
import com.bindj.services.enums.ItemCondition;
import com.bindj.services.enums.ListingType;
import com.bindj.services.enums.ModerationStatus;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.payments.StripePaymentService;
import com.bindj.services.repositories.CategoryRepository;
import com.bindj.services.repositories.PaymentTransactionRepository;
import com.bindj.services.repositories.ServiceListingRepository;
import com.bindj.services.repositories.ServicePhotoRepository;
import com.bindj.services.repositories.ServiceReviewRepository;
import com.bindj.services.repositories.TransactionMessageRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/services")
@Tag(name = "Services", description = "Gestion des annonces de services et photos entre déposeurs d'annonces, clients et admin")
public class ServiceController {

    private static final int MAX_PHOTOS_PER_SERVICE = 4;
    private static final long MAX_PHOTO_SIZE_BYTES = 5L * 1024 * 1024; // 5 Mo
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif"
    );

    private final ServiceListingRepository repository;
    private final ServicePhotoRepository photoRepository;
    private final CategoryRepository categoryRepository;
    private final TransactionMessageRepository messageRepository;
    private final ServiceReviewRepository reviewRepository;
    private final PaymentTransactionRepository paymentRepository;

    public ServiceController(
            ServiceListingRepository repository,
            ServicePhotoRepository photoRepository,
            CategoryRepository categoryRepository,
            TransactionMessageRepository messageRepository,
            ServiceReviewRepository reviewRepository,
            PaymentTransactionRepository paymentRepository
    ) {
        this.repository = repository;
        this.photoRepository = photoRepository;
        this.categoryRepository = categoryRepository;
        this.messageRepository = messageRepository;
        this.reviewRepository = reviewRepository;
        this.paymentRepository = paymentRepository;
    }

    public record CreateServiceRequest(
            String title,
            String description,
            String category,
            BigDecimal price,
            String location,
            ListingType listingType,
            ItemCondition itemCondition,
            DeliveryMode deliveryMode,
            Integer stockQuantity
    ) {}

    public record RejectModerationRequest(String reason) {}

    public record ServiceDto(
            Long id,
            String title,
            String description,
            String category,
            BigDecimal price,
            String location,
            ListingType listingType,
            ItemCondition itemCondition,
            DeliveryMode deliveryMode,
            Integer stockQuantity,
            ServiceStatus status,
            ModerationStatus moderationStatus,
            Instant moderationDeadline,
            Instant moderatedAt,
            String moderationNote,
            Instant createdAt,
            String publisherUsername,
            String publisherDisplayName,
            boolean publisherPro,
            String clientUsername,
            String clientDisplayName,
            List<String> photoUrls,
            boolean featured,
            Instant featuredUntil,
            Double providerRating,
            long providerReviewCount,
            boolean hasReview
    ) {}

    private ServiceDto toDto(ServiceListing s) {
        List<String> photoUrls = photoRepository.findPhotoIdsByServiceId(s.getId())
                .stream()
                .map(photoId -> "/api/services/photos/" + photoId)
                .toList();

        Double rawAvg = reviewRepository.findAverageRatingByProviderId(s.getPublisher().getId());
        Double roundedAvg = rawAvg != null ? Math.round(rawAvg * 10.0) / 10.0 : null;
        long reviewCount = reviewRepository.countByProviderId(s.getPublisher().getId());
        boolean hasReview = reviewRepository.existsByServiceListingId(s.getId());

        return new ServiceDto(
                s.getId(),
                s.getTitle(),
                s.getDescription(),
                s.getCategory(),
                s.getPrice(),
                s.getLocation(),
                s.getListingType(),
                s.getItemCondition(),
                s.getDeliveryMode(),
                s.getStockQuantity(),
                s.getStatus(),
                s.getModerationStatus(),
                s.getModerationDeadline(),
                s.getModeratedAt(),
                s.getModerationNote(),
                s.getCreatedAt(),
                s.getPublisher().getUsername(),
                s.getPublisher().getDisplayName(),
                s.getPublisher().isPro(),
                s.getClient() != null ? s.getClient().getUsername() : null,
                s.getClient() != null ? s.getClient().getDisplayName() : null,
                photoUrls,
                s.isFeatured(),
                s.getFeaturedUntil(),
                roundedAvg,
                reviewCount,
                hasReview
        );
    }

    @GetMapping
    @Operation(summary = "Lister les annonces validées (plus les annonces en attente du déposeur connecté ou toutes pour ADMIN)")
    public List<ServiceDto> findAll(Authentication authentication) {
        AppUser currentUser = (authentication != null && authentication.getPrincipal() instanceof AppUser u) ? u : null;
        boolean isAdmin = currentUser != null && currentUser.getRole() == Role.ADMIN;

        return repository.findAllByOrderByCreatedAtDesc()
                .stream()
                .filter(s -> s.isApproved()
                        || isAdmin
                        || (currentUser != null && s.getPublisher().getId().equals(currentUser.getId())))
                .sorted(Comparator.comparing(ServiceListing::isFeatured).reversed()
                        .thenComparing(ServiceListing::getCreatedAt, Comparator.reverseOrder()))
                .map(this::toDto)
                .toList();
    }

    @GetMapping("/{id:\\d+}")
    @Operation(summary = "Consulter le détail d'une annonce (public si validée, ou réservé au déposeur/ADMIN si en attente)")
    public ServiceDto findById(@PathVariable Long id, Authentication authentication) {
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));
        if (!listing.isApproved()) {
            AppUser currentUser = (authentication != null && authentication.getPrincipal() instanceof AppUser u) ? u : null;
            boolean allowed = currentUser != null
                    && (currentUser.getRole() == Role.ADMIN || listing.getPublisher().getId().equals(currentUser.getId()));
            if (!allowed) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cette annonce est en attente de validation par un administrateur.");
            }
        }
        return toDto(listing);
    }

    @GetMapping("/my-announcements")
    @Operation(summary = "Lister les annonces que j'ai déposées (PUBLISHER / ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    public List<ServiceDto> myAnnouncements(Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        return repository.findByPublisherOrderByCreatedAtDesc(currentUser)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @GetMapping("/my-bookings")
    @Operation(summary = "Lister les services que j'ai réservés (tout utilisateur connecté)")
    @SecurityRequirement(name = "bearerAuth")
    public List<ServiceDto> myBookings(Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        return repository.findByClientOrderByCreatedAtDesc(currentUser)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Déposer une nouvelle annonce de service (PUBLISHER / ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponse(responseCode = "201", description = "Annonce de service publiée")
    public ServiceDto create(@RequestBody CreateServiceRequest req, Authentication authentication) {
        AppUser publisher = (AppUser) authentication.getPrincipal();

        if (!publisher.isEmailVerified()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Veuillez valider votre adresse email avant de publier une annonce."
            );
        }

        if (!publisher.isPro()) {
            long activeAds = repository.countByPublisherAndStatusIn(
                    publisher,
                    List.of(ServiceStatus.OPEN, ServiceStatus.RESERVED)
            );
            if (activeAds >= StripePaymentService.FREE_MAX_ACTIVE_ADS) {
                throw new ResponseStatusException(
                        HttpStatus.PAYMENT_REQUIRED,
                        "Limite du compte Gratuit atteinte (" + StripePaymentService.FREE_MAX_ACTIVE_ADS
                                + " annonces actives max). Passez au Compte Pro pour publier en illimité !"
                );
            }
        }

        String title = req.title() == null ? "" : req.title().trim();
        if (title.length() < 3) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le titre du service doit contenir au moins 3 caractères.");
        }
        if (req.price() != null && req.price().compareTo(BigDecimal.ZERO) < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le prix ne peut pas être négatif.");
        }

        String resolvedCategory;
        if (req.category() == null || req.category().isBlank()) {
            resolvedCategory = categoryRepository.findAllByOrderByNameAsc()
                    .stream()
                    .findFirst()
                    .map(c -> c.getName())
                    .orElse("Autre");
        } else {
            resolvedCategory = categoryRepository.findByNameIgnoreCase(req.category().trim())
                    .map(c -> c.getName())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.BAD_REQUEST,
                            "Catégorie inconnue : " + req.category().trim()
                    ));
        }

        ListingType resolvedType = req.listingType() != null ? req.listingType() : ListingType.SERVICE;

        Instant now = Instant.now();
        ServiceListing listing = new ServiceListing();
        listing.setTitle(title);
        listing.setDescription(req.description() != null ? req.description().trim() : "");
        listing.setCategory(resolvedCategory);
        listing.setPrice(req.price());
        listing.setLocation(req.location() != null ? req.location().trim() : "");
        listing.setListingType(resolvedType);
        if (resolvedType == ListingType.ARTICLE) {
            int stock = req.stockQuantity() != null ? req.stockQuantity() : 1;
            if (stock < 1 || stock > 999) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La quantité en stock doit être comprise entre 1 et 999.");
            }
            listing.setStockQuantity(stock);
            listing.setItemCondition(req.itemCondition() != null ? req.itemCondition() : ItemCondition.NEW);
            listing.setDeliveryMode(req.deliveryMode() != null ? req.deliveryMode() : DeliveryMode.BOTH);
        } else {
            listing.setStockQuantity(null);
            listing.setItemCondition(null);
            listing.setDeliveryMode(null);
        }
        listing.setStatus(ServiceStatus.OPEN);
        listing.setCreatedAt(now);
        listing.setPublisher(publisher);

        if (publisher.getRole() == Role.ADMIN) {
            listing.setModerationStatus(ModerationStatus.APPROVED);
            listing.setModeratedAt(now);
        } else {
            listing.setModerationStatus(ModerationStatus.PENDING_APPROVAL);
            listing.setModerationDeadline(now.plus(24, ChronoUnit.HOURS));
        }

        return toDto(repository.save(listing));
    }

    @PostMapping(value = "/{id}/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Ajouter jusqu'à 4 photos à une annonce (son Déposeur ou ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    @Transactional
    public ServiceDto uploadPhotos(
            @PathVariable Long id,
            @RequestParam("files") List<MultipartFile> files,
            Authentication authentication
    ) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        boolean isAdmin = currentUser.getRole() == Role.ADMIN;
        boolean isPublisher = listing.getPublisher().getId().equals(currentUser.getId());
        if (!isAdmin && !isPublisher) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vous ne pouvez ajouter des photos qu'à vos propres annonces.");
        }

        if (files == null || files.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Veuillez sélectionner au moins une photo.");
        }

        int maxAllowedPhotos = currentUser.isPro()
                ? StripePaymentService.PRO_MAX_PHOTOS
                : StripePaymentService.FREE_MAX_PHOTOS;

        long existingCount = photoRepository.countByServiceListingId(id);
        if (existingCount + files.size() > maxAllowedPhotos) {
            long remaining = Math.max(0, maxAllowedPhotos - existingCount);
            String upgradeMsg = currentUser.isPro()
                    ? "Une annonce peut contenir au maximum " + maxAllowedPhotos + " photos (places restantes : " + remaining + ")."
                    : "Compte Gratuit limité à " + maxAllowedPhotos + " photo par annonce. Passez au Compte Pro pour ajouter jusqu'à "
                    + StripePaymentService.PRO_MAX_PHOTOS + " photos !";
            throw new ResponseStatusException(
                    currentUser.isPro() ? HttpStatus.BAD_REQUEST : HttpStatus.PAYMENT_REQUIRED,
                    upgradeMsg
            );
        }

        for (MultipartFile file : files) {
            if (file.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Un des fichiers image est vide.");
            }
            if (file.getSize() > MAX_PHOTO_SIZE_BYTES) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chaque photo doit faire au maximum 5 Mo.");
            }
            String contentType = file.getContentType();
            if (contentType == null || !ALLOWED_CONTENT_TYPES.contains(contentType.toLowerCase())) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Format non supporté (formats acceptés : JPEG, PNG, WebP, GIF)."
                );
            }

            try {
                ServicePhoto photo = new ServicePhoto(
                        contentType.toLowerCase(),
                        file.getOriginalFilename(),
                        file.getBytes(),
                        listing
                );
                photoRepository.save(photo);
            } catch (IOException e) {
                throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Erreur lors de la lecture de l'image.");
            }
        }

        return toDto(listing);
    }

    @GetMapping("/photos/{photoId}")
    @Operation(summary = "Récupérer une photo d'annonce par son identifiant")
    public ResponseEntity<byte[]> getPhoto(@PathVariable Long photoId) {
        ServicePhoto photo = photoRepository.findById(photoId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Photo introuvable."));

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.getContentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofHours(24)).cachePublic())
                .body(photo.getData());
    }

    @DeleteMapping("/{id}/photos/{photoId}")
    @Operation(summary = "Supprimer une photo d'une annonce (son Déposeur ou ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    @Transactional
    public ServiceDto deletePhoto(
            @PathVariable Long id,
            @PathVariable Long photoId,
            Authentication authentication
    ) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        boolean isAdmin = currentUser.getRole() == Role.ADMIN;
        boolean isPublisher = listing.getPublisher().getId().equals(currentUser.getId());
        if (!isAdmin && !isPublisher) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Action réservée au déposeur de l'annonce ou à un admin.");
        }

        ServicePhoto photo = photoRepository.findByIdAndServiceListingId(photoId, id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Photo introuvable."));

        photoRepository.delete(photo);
        return toDto(listing);
    }

    @PostMapping("/{id}/book")
    @Operation(summary = "Réserver un service (tout utilisateur connecté sauf son propre déposeur)")
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Service réservé"),
            @ApiResponse(responseCode = "400", description = "Action non autorisée"),
            @ApiResponse(responseCode = "404", description = "Service introuvable"),
            @ApiResponse(responseCode = "409", description = "Service déjà réservé ou terminé")
    })
    public ServiceDto book(@PathVariable Long id, Authentication authentication) {
        AppUser client = (AppUser) authentication.getPrincipal();
        if (!client.isEmailVerified()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Veuillez valider votre adresse email avant de réserver ou commander."
            );
        }
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Service introuvable."));

        if (!listing.isApproved()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cette annonce est en attente de validation par un administrateur.");
        }
        if (listing.getPublisher().getId().equals(client.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous ne pouvez pas réserver votre propre annonce.");
        }
        if (listing.getStatus() != ServiceStatus.OPEN) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    listing.isArticle() ? "Cet article est épuisé ou vendu." : "Ce service n'est plus disponible.");
        }

        if (listing.isArticle()) {
            int available = listing.getStockQuantity() != null ? listing.getStockQuantity() : 1;
            if (available <= 0) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Cet article est en rupture de stock.");
            }
            int remaining = available - 1;
            listing.setStockQuantity(remaining);
            listing.setClient(client);
            if (remaining <= 0) {
                listing.setStatus(ServiceStatus.COMPLETED);
            }
            return toDto(repository.save(listing));
        }

        listing.setClient(client);
        listing.setStatus(ServiceStatus.RESERVED);
        return toDto(repository.save(listing));
    }

    @PostMapping("/{id}/cancel")
    @Operation(summary = "Annuler une réservation (Client, Déposeur d'annonce ou ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    public ServiceDto cancelBooking(@PathVariable Long id, Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Service introuvable."));

        if (listing.getStatus() != ServiceStatus.RESERVED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Seul un service réservé peut être annulé.");
        }

        boolean isAdmin = currentUser.getRole() == Role.ADMIN;
        boolean isPublisher = listing.getPublisher().getId().equals(currentUser.getId());
        boolean isClient = listing.getClient() != null && listing.getClient().getId().equals(currentUser.getId());
        if (!isAdmin && !isPublisher && !isClient) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vous n'êtes pas autorisé à annuler cette réservation.");
        }

        listing.setClient(null);
        listing.setStatus(ServiceStatus.OPEN);
        return toDto(repository.save(listing));
    }

    @PostMapping("/{id}/complete")
    @Operation(summary = "Marquer le service comme terminé (Client, Déposeur d'annonce ou ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    public ServiceDto complete(@PathVariable Long id, Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Service introuvable."));

        if (listing.getStatus() != ServiceStatus.RESERVED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Le service doit être réservé avant d'être marqué terminé.");
        }

        boolean isAdmin = currentUser.getRole() == Role.ADMIN;
        boolean isPublisher = listing.getPublisher().getId().equals(currentUser.getId());
        boolean isClient = listing.getClient() != null && listing.getClient().getId().equals(currentUser.getId());
        if (!isAdmin && !isPublisher && !isClient) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Seul le déposeur, le client ou un admin peut clôturer ce service.");
        }

        listing.setStatus(ServiceStatus.COMPLETED);
        return toDto(repository.save(listing));
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "Valider une annonce en attente (sous 24 h) pour la publier dans le catalogue (ADMIN uniquement)")
    @SecurityRequirement(name = "bearerAuth")
    public ServiceDto approve(@PathVariable Long id, Authentication authentication) {
        AppUser admin = (AppUser) authentication.getPrincipal();
        if (admin.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Seul un administrateur peut valider une annonce.");
        }
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        listing.setModerationStatus(ModerationStatus.APPROVED);
        listing.setModeratedAt(Instant.now());
        listing.setModerationNote(null);
        return toDto(repository.save(listing));
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Refuser une annonce en attente avec motif optionnel (ADMIN uniquement)")
    @SecurityRequirement(name = "bearerAuth")
    public ServiceDto reject(
            @PathVariable Long id,
            @RequestBody(required = false) RejectModerationRequest req,
            Authentication authentication
    ) {
        AppUser admin = (AppUser) authentication.getPrincipal();
        if (admin.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Seul un administrateur peut refuser une annonce.");
        }
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        String reason = (req != null && req.reason() != null && !req.reason().isBlank())
                ? req.reason().trim()
                : "Annonce non conforme aux règles de publication.";
        if (reason.length() > 250) {
            reason = reason.substring(0, 250);
        }

        listing.setModerationStatus(ModerationStatus.REJECTED);
        listing.setModeratedAt(Instant.now());
        listing.setModerationNote(reason);
        return toDto(repository.save(listing));
    }

    @PostMapping("/{id}/resubmit")
    @Operation(summary = "Re-soumettre une annonce refusée à la validation Admin sous 24 h (Déposeur ou ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    public ServiceDto resubmit(@PathVariable Long id, Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        boolean isAdmin = currentUser.getRole() == Role.ADMIN;
        boolean isPublisher = listing.getPublisher().getId().equals(currentUser.getId());
        if (!isAdmin && !isPublisher) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vous ne pouvez re-soumettre que vos propres annonces.");
        }
        if (listing.getModerationStatus() != ModerationStatus.REJECTED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Seule une annonce refusée peut être re-soumise.");
        }

        Instant now = Instant.now();
        listing.setModerationStatus(ModerationStatus.PENDING_APPROVAL);
        listing.setModerationDeadline(now.plus(24, ChronoUnit.HOURS));
        listing.setModeratedAt(null);
        listing.setModerationNote(null);
        return toDto(repository.save(listing));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Supprimer une annonce et ses photos (ADMIN uniquement)")
    @SecurityRequirement(name = "bearerAuth")
    @Transactional
    public void delete(@PathVariable Long id, Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();

        if (currentUser.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Seul un administrateur peut supprimer une annonce.");
        }

        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        reviewRepository.deleteByServiceListingId(listing.getId());
        paymentRepository.deleteByServiceListingId(listing.getId());
        messageRepository.deleteByServiceListingId(listing.getId());
        photoRepository.deleteByServiceListingId(listing.getId());
        repository.delete(listing);
    }
}
