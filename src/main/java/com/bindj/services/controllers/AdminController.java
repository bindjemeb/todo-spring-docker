package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.mail.EmailVerificationService;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.repositories.PaymentTransactionRepository;
import com.bindj.services.repositories.ServiceListingRepository;
import com.bindj.services.repositories.ServicePhotoRepository;
import com.bindj.services.repositories.ServiceReviewRepository;
import com.bindj.services.repositories.TransactionMessageRepository;
import com.bindj.services.security.JwtAuthFilter;
import com.bindj.services.security.JwtService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/admin")
@Tag(name = "Administration", description = "Gestion des utilisateurs et des rôles (ADMIN uniquement)")
@SecurityRequirement(name = "bearerAuth")
public class AdminController {

    private static final Logger log = LogManager.getLogger(AdminController.class);

    private final AppUserRepository userRepository;
    private final ServiceListingRepository serviceRepository;
    private final ServicePhotoRepository photoRepository;
    private final TransactionMessageRepository messageRepository;
    private final ServiceReviewRepository reviewRepository;
    private final PaymentTransactionRepository paymentRepository;
    private final JwtService jwtService;
    private final EmailVerificationService emailVerificationService;
    private final boolean cookieSecure;

    public AdminController(
            AppUserRepository userRepository,
            ServiceListingRepository serviceRepository,
            ServicePhotoRepository photoRepository,
            TransactionMessageRepository messageRepository,
            ServiceReviewRepository reviewRepository,
            PaymentTransactionRepository paymentRepository,
            JwtService jwtService,
            EmailVerificationService emailVerificationService,
            @Value("${app.cookie.secure:false}") boolean cookieSecure
    ) {
        this.userRepository = userRepository;
        this.serviceRepository = serviceRepository;
        this.photoRepository = photoRepository;
        this.messageRepository = messageRepository;
        this.reviewRepository = reviewRepository;
        this.paymentRepository = paymentRepository;
        this.jwtService = jwtService;
        this.emailVerificationService = emailVerificationService;
        this.cookieSecure = cookieSecure;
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
            Instant proUntil,
            boolean emailVerified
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
                    u.getProUntil(),
                    u.isEmailVerified()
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

    @PostMapping("/users/{id}/impersonate")
    @Operation(summary = "Se connecter à la place d'un utilisateur (ADMIN uniquement)")
    public AuthController.AuthResponse impersonateUser(
            @PathVariable Long id,
            Authentication authentication,
            HttpServletResponse response
    ) {
        AppUser currentAdmin = (AppUser) authentication.getPrincipal();
        if (currentAdmin.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Action réservée à l'administrateur.");
        }

        AppUser target = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));

        if (currentAdmin.getId().equals(target.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous êtes déjà connecté sur ce compte.");
        }

        String token = jwtService.generateToken(target.getUsername(), target.getRole());
        ResponseCookie cookie = ResponseCookie.from(JwtAuthFilter.JWT_COOKIE_NAME, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .sameSite("Lax")
                .maxAge(Duration.ofHours(24))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());

        log.info("[AUDIT][IMPERSONATE] Admin @{} s'est connecté en tant que @{} (role={})",
                currentAdmin.getUsername(), target.getUsername(), target.getRole());

        return new AuthController.AuthResponse(
                token,
                target.getUsername(),
                target.getDisplayName(),
                target.getEmail(),
                target.getPhone(),
                target.getCountry(),
                target.getCountryCode(),
                target.getRole(),
                target.isPro(),
                target.getProUntil(),
                target.isEmailVerified(),
                null
        );
    }

    @PostMapping("/users/{id}/verify-email")
    @Operation(summary = "Valider manuellement l'adresse email d'un utilisateur (ADMIN uniquement)")
    public UserSummary verifyUserEmail(
            @PathVariable Long id,
            Authentication authentication
    ) {
        AppUser currentAdmin = (AppUser) authentication.getPrincipal();
        AppUser target = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
        return UserSummary.from(emailVerificationService.markVerifiedByAdmin(target, currentAdmin));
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
