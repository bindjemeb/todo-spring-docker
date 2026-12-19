package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.repositories.ServiceListingRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/services")
@Tag(name = "Services", description = "Gestion des annonces de services entre déposeurs d'annonces, clients et admin")
public class ServiceController {

    private final ServiceListingRepository repository;

    public ServiceController(ServiceListingRepository repository) {
        this.repository = repository;
    }

    public record CreateServiceRequest(
            String title,
            String description,
            String category,
            BigDecimal price,
            String location
    ) {}

    public record ServiceDto(
            Long id,
            String title,
            String description,
            String category,
            BigDecimal price,
            String location,
            ServiceStatus status,
            Instant createdAt,
            String publisherUsername,
            String publisherDisplayName,
            String clientUsername,
            String clientDisplayName
    ) {
        public static ServiceDto from(ServiceListing s) {
            return new ServiceDto(
                    s.getId(),
                    s.getTitle(),
                    s.getDescription(),
                    s.getCategory(),
                    s.getPrice(),
                    s.getLocation(),
                    s.getStatus(),
                    s.getCreatedAt(),
                    s.getPublisher().getUsername(),
                    s.getPublisher().getDisplayName(),
                    s.getClient() != null ? s.getClient().getUsername() : null,
                    s.getClient() != null ? s.getClient().getDisplayName() : null
            );
        }
    }

    @GetMapping
    @Operation(summary = "Lister toutes les annonces de services")
    public List<ServiceDto> findAll() {
        return repository.findAllByOrderByCreatedAtDesc()
                .stream()
                .map(ServiceDto::from)
                .toList();
    }

    @GetMapping("/my-announcements")
    @Operation(summary = "Lister les annonces que j'ai déposées (PUBLISHER / ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    public List<ServiceDto> myAnnouncements(Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        return repository.findByPublisherOrderByCreatedAtDesc(currentUser)
                .stream()
                .map(ServiceDto::from)
                .toList();
    }

    @GetMapping("/my-bookings")
    @Operation(summary = "Lister les services que j'ai réservés (CLIENT / ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    public List<ServiceDto> myBookings(Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        return repository.findByClientOrderByCreatedAtDesc(currentUser)
                .stream()
                .map(ServiceDto::from)
                .toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Déposer une nouvelle annonce de service (PUBLISHER / ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponse(responseCode = "201", description = "Annonce de service publiée")
    public ServiceDto create(@RequestBody CreateServiceRequest req, Authentication authentication) {
        AppUser publisher = (AppUser) authentication.getPrincipal();

        String title = req.title() == null ? "" : req.title().trim();
        if (title.length() < 3) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le titre du service doit contenir au moins 3 caractères.");
        }
        if (req.price() != null && req.price().compareTo(BigDecimal.ZERO) < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le prix ne peut pas être négatif.");
        }

        ServiceListing listing = new ServiceListing();
        listing.setTitle(title);
        listing.setDescription(req.description() != null ? req.description().trim() : "");
        listing.setCategory(req.category() != null && !req.category().isBlank() ? req.category().trim() : "Autre");
        listing.setPrice(req.price());
        listing.setLocation(req.location() != null ? req.location().trim() : "");
        listing.setStatus(ServiceStatus.OPEN);
        listing.setCreatedAt(Instant.now());
        listing.setPublisher(publisher);

        return ServiceDto.from(repository.save(listing));
    }

    @PostMapping("/{id}/book")
    @Operation(summary = "Réserver un service en tant que client (CLIENT / ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Service réservé"),
            @ApiResponse(responseCode = "400", description = "Action non autorisée"),
            @ApiResponse(responseCode = "404", description = "Service introuvable"),
            @ApiResponse(responseCode = "409", description = "Service déjà réservé ou terminé")
    })
    public ServiceDto book(@PathVariable Long id, Authentication authentication) {
        AppUser client = (AppUser) authentication.getPrincipal();
        ServiceListing listing = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Service introuvable."));

        if (listing.getPublisher().getId().equals(client.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous ne pouvez pas réserver votre propre annonce.");
        }
        if (listing.getStatus() != ServiceStatus.OPEN) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce service n'est plus disponible.");
        }

        listing.setClient(client);
        listing.setStatus(ServiceStatus.RESERVED);
        return ServiceDto.from(repository.save(listing));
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
        return ServiceDto.from(repository.save(listing));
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
        return ServiceDto.from(repository.save(listing));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Supprimer une annonce (son Déposeur ou ADMIN)")
    @SecurityRequirement(name = "bearerAuth")
    public void delete(@PathVariable Long id, Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();

        if (currentUser.getRole() == Role.ADMIN) {
            ServiceListing listing = repository.findById(id)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));
            repository.delete(listing);
            return;
        }

        ServiceListing listing = repository.findByIdAndPublisher(id, currentUser)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable ou non autorisée."));
        repository.delete(listing);
    }
}
