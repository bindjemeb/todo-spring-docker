package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.repositories.PaymentTransactionRepository;
import com.bindj.services.repositories.ServiceListingRepository;
import com.bindj.services.repositories.ServicePhotoRepository;
import com.bindj.services.repositories.ServiceReviewRepository;
import com.bindj.services.repositories.TransactionMessageRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/admin")
@Tag(name = "Administration", description = "Gestion des utilisateurs et des rôles (ADMIN uniquement)")
@SecurityRequirement(name = "bearerAuth")
public class AdminController {

    private final AppUserRepository userRepository;
    private final ServiceListingRepository serviceRepository;
    private final ServicePhotoRepository photoRepository;
    private final TransactionMessageRepository messageRepository;
    private final ServiceReviewRepository reviewRepository;
    private final PaymentTransactionRepository paymentRepository;

    public AdminController(
            AppUserRepository userRepository,
            ServiceListingRepository serviceRepository,
            ServicePhotoRepository photoRepository,
            TransactionMessageRepository messageRepository,
            ServiceReviewRepository reviewRepository,
            PaymentTransactionRepository paymentRepository
    ) {
        this.userRepository = userRepository;
        this.serviceRepository = serviceRepository;
        this.photoRepository = photoRepository;
        this.messageRepository = messageRepository;
        this.reviewRepository = reviewRepository;
        this.paymentRepository = paymentRepository;
    }

    public record UserSummary(
            Long id,
            String username,
            String displayName,
            String email,
            String phone,
            String country,
            String countryCode,
            Role role,
            boolean pro,
            Instant proUntil
    ) {
        public static UserSummary from(AppUser u) {
            return new UserSummary(
                    u.getId(),
                    u.getUsername(),
                    u.getDisplayName(),
                    u.getEmail(),
                    u.getPhone(),
                    u.getCountry(),
                    u.getCountryCode(),
                    u.getRole(),
                    u.isPro(),
                    u.getProUntil()
            );
        }
    }

    public record UpdateRoleRequest(Role role) {}

    @GetMapping("/users")
    @Operation(summary = "Lister tous les utilisateurs et leurs rôles")
    public List<UserSummary> listUsers() {
        return userRepository.findAll(Sort.by(Sort.Direction.ASC, "id"))
                .stream()
                .map(UserSummary::from)
                .toList();
    }

    @PatchMapping("/users/{id}/role")
    @Operation(summary = "Modifier le rôle d'un utilisateur (ADMIN, CLIENT, PUBLISHER)")
    public UserSummary updateUserRole(
            @PathVariable Long id,
            @RequestBody UpdateRoleRequest req,
            Authentication authentication
    ) {
        if (req.role() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le rôle est obligatoire.");
        }

        AppUser currentAdmin = (AppUser) authentication.getPrincipal();
        AppUser target = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));

        if (currentAdmin.getId().equals(target.getId()) && req.role() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous ne pouvez pas retirer votre propre rôle ADMIN.");
        }

        target.setRole(req.role());
        return UserSummary.from(userRepository.save(target));
    }

    @DeleteMapping("/users/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    @Operation(summary = "Supprimer un compte utilisateur (sauf soi-même)")
    public void deleteUser(@PathVariable Long id, Authentication authentication) {
        AppUser currentAdmin = (AppUser) authentication.getPrincipal();
        AppUser target = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));

        if (currentAdmin.getId().equals(target.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous ne pouvez pas supprimer votre propre compte.");
        }

        // Libère les réservations où cet utilisateur était client
        List<ServiceListing> bookings = serviceRepository.findByClientOrderByCreatedAtDesc(target);
        for (ServiceListing s : bookings) {
            s.setClient(null);
            if (s.getStatus() == ServiceStatus.RESERVED) {
                s.setStatus(ServiceStatus.OPEN);
            }
            serviceRepository.save(s);
        }

        // Supprime les avis, paiements et messages liés à cet utilisateur ou à ses annonces
        reviewRepository.deleteByAuthorOrProvider(target, target);
        paymentRepository.deleteByUser(target);
        messageRepository.deleteBySenderOrRecipientOrClient(target, target, target);

        // Supprime les photos puis les annonces déposées par cet utilisateur
        List<ServiceListing> ads = serviceRepository.findByPublisherOrderByCreatedAtDesc(target);
        for (ServiceListing ad : ads) {
            reviewRepository.deleteByServiceListingId(ad.getId());
            paymentRepository.deleteByServiceListingId(ad.getId());
            messageRepository.deleteByServiceListingId(ad.getId());
            photoRepository.deleteByServiceListingId(ad.getId());
        }
        serviceRepository.deleteAll(ads);

        userRepository.delete(target);
    }
}
