package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.enums.Role;
import com.bindj.services.mail.EmailVerificationService;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.security.JwtAuthFilter;
import com.bindj.services.security.JwtService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "Authentification", description = "Inscription (Client / Déposeur d'annonce), connexion et profil")
public class AuthController {

    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final Pattern PHONE_PATTERN = Pattern.compile("^\\+?[0-9]{8,15}$");
    private static final Pattern COUNTRY_CODE_PATTERN = Pattern.compile("^[A-Z]{2,3}$");

    private static final Map<String, String> COUNTRY_TO_CODE = Map.ofEntries(
            Map.entry("france", "FR"),
            Map.entry("cameroun", "CM"),
            Map.entry("côte d'ivoire", "CI"),
            Map.entry("cote d'ivoire", "CI"),
            Map.entry("sénégal", "SN"),
            Map.entry("senegal", "SN"),
            Map.entry("bénin", "BJ"),
            Map.entry("benin", "BJ"),
            Map.entry("togo", "TG"),
            Map.entry("gabon", "GA"),
            Map.entry("congo", "CG"),
            Map.entry("rd congo", "CD"),
            Map.entry("mali", "ML"),
            Map.entry("burkina faso", "BF"),
            Map.entry("niger", "NE"),
            Map.entry("guinée", "GN"),
            Map.entry("guinee", "GN"),
            Map.entry("tchad", "TD"),
            Map.entry("maroc", "MA"),
            Map.entry("tunisie", "TN"),
            Map.entry("algérie", "DZ"),
            Map.entry("algerie", "DZ"),
            Map.entry("nigeria", "NG"),
            Map.entry("ghana", "GH"),
            Map.entry("kenya", "KE"),
            Map.entry("afrique du sud", "ZA"),
            Map.entry("belgique", "BE"),
            Map.entry("suisse", "CH"),
            Map.entry("canada", "CA"),
            Map.entry("royaume-uni", "GB"),
            Map.entry("états-unis", "US"),
            Map.entry("etats-unis", "US")
    );

    public static String resolveCountryCode(String requestedCode, String country) {
        if (requestedCode != null && !requestedCode.isBlank()) {
            String upper = requestedCode.trim().toUpperCase(Locale.ROOT);
            if (!COUNTRY_CODE_PATTERN.matcher(upper).matches()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Code pays invalide (ex. FR, CM, CI, SN).");
            }
            return upper;
        }
        if (country != null && !country.isBlank()) {
            return COUNTRY_TO_CODE.getOrDefault(country.trim().toLowerCase(Locale.ROOT), "XX");
        }
        return "FR";
    }

    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final EmailVerificationService emailVerificationService;
    private final boolean cookieSecure;

    public AuthController(
            AppUserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            EmailVerificationService emailVerificationService,
            @Value("${app.cookie.secure:false}") boolean cookieSecure
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.emailVerificationService = emailVerificationService;
        this.cookieSecure = cookieSecure;
    }

    public record RegisterRequest(
            String username,
            String email,
            String phone,
            String country,
            String countryCode,
            String password,
            String displayName,
            Role role
    ) {}

    public record LoginRequest(String username, String password) {}

    public record AuthResponse(
            String token,
            String username,
            String displayName,
            String email,
            String phone,
            String country,
            String countryCode,
            Role role,
            boolean pro,
            Instant proUntil,
            boolean emailVerified,
            String demoVerificationUrl
    ) {}

    public record UserProfile(
            String username,
            String displayName,
            String email,
            String phone,
            String country,
            String countryCode,
            Role role,
            boolean pro,
            Instant proUntil,
            boolean emailVerified,
            String demoVerificationUrl
    ) {}

    public record VerifyEmailResponse(
            boolean verified,
            String username,
            String email,
            String message
    ) {}

    public record ResendVerificationResponse(
            boolean sent,
            boolean alreadyVerified,
            boolean smtpConfigured,
            String demoVerificationUrl,
            String message
    ) {}

    public record UpdateProfileRequest(
            String displayName,
            String email,
            String phone,
            String country,
            String countryCode,
            String currentPassword,
            String newPassword
    ) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Créer un compte Client ou Déposeur d'annonce (email et téléphone uniques)")
    public AuthResponse register(@RequestBody RegisterRequest req, HttpServletResponse response) {
        String username = req.username() == null ? "" : req.username().trim().toLowerCase();
        String email = req.email() == null ? "" : req.email().trim().toLowerCase();
        String phone = req.phone() == null ? "" : req.phone().trim().replaceAll("[\\s.\\-()]", "");
        String country = (req.country() == null || req.country().isBlank()) ? "France" : req.country().trim();
        if (country.length() > 80) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le nom du pays est trop long (80 caractères max).");
        }
        String countryCode = resolveCountryCode(req.countryCode(), country);
        String password = req.password() == null ? "" : req.password();
        String displayName = (req.displayName() == null || req.displayName().isBlank())
                ? username
                : req.displayName().trim();
        Role requestedRole = req.role() == null ? Role.CLIENT : req.role();

        if (requestedRole == Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Impossible de s'inscrire directement avec le rôle ADMIN.");
        }
        if (username.length() < 3) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le nom d'utilisateur doit contenir au moins 3 caractères.");
        }
        if (!EMAIL_PATTERN.matcher(email).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Veuillez saisir une adresse email valide.");
        }
        if (!PHONE_PATTERN.matcher(phone).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Veuillez saisir un numéro de téléphone valide (8 à 15 chiffres).");
        }
        if (password.length() < 4) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le mot de passe doit contenir au moins 4 caractères.");
        }
        if (userRepository.existsByUsernameIgnoreCase(username)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce nom d'utilisateur est déjà pris.");
        }
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cette adresse email est déjà utilisée par un autre compte.");
        }
        if (userRepository.existsByPhone(phone)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce numéro de téléphone est déjà utilisé par un autre compte.");
        }

        AppUser user = new AppUser(username, displayName, email, phone, passwordEncoder.encode(password), requestedRole);
        user.setCountry(country);
        user.setCountryCode(countryCode);
        user.setEmailVerified(false);
        userRepository.save(user);

        EmailVerificationService.SendResult mailRes = emailVerificationService.issueAndSendVerification(user);

        String token = jwtService.generateToken(user.getUsername(), user.getRole());
        addJwtCookie(response, token);
        return new AuthResponse(
                token, user.getUsername(), user.getDisplayName(),
                user.getEmail(), user.getPhone(), user.getCountry(), user.getCountryCode(), user.getRole(),
                user.isPro(), user.getProUntil(), user.isEmailVerified(), mailRes.demoVerificationUrl()
        );
    }

    @PostMapping("/login")
    @Operation(summary = "Se connecter par nom d'utilisateur ou email et obtenir un token JWT")
    public AuthResponse login(@RequestBody LoginRequest req, HttpServletResponse response) {
        String identifier = req.username() == null ? "" : req.username().trim().toLowerCase();
        String password = req.password() == null ? "" : req.password();

        AppUser user = userRepository.findByUsernameIgnoreCase(identifier)
                .or(() -> userRepository.findByEmailIgnoreCase(identifier))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Identifiant ou mot de passe incorrect."));

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Identifiant ou mot de passe incorrect.");
        }

        String token = jwtService.generateToken(user.getUsername(), user.getRole());
        addJwtCookie(response, token);
        return new AuthResponse(
                token, user.getUsername(), user.getDisplayName(),
                user.getEmail(), user.getPhone(), user.getCountry(), user.getCountryCode(), user.getRole(),
                user.isPro(), user.getProUntil(), user.isEmailVerified(), null
        );
    }

    @GetMapping("/verify-email")
    @Operation(summary = "Valider une adresse email grâce au jeton reçu par email (lien public valable 24 h)")
    public VerifyEmailResponse verifyEmail(@RequestParam("token") String token) {
        AppUser verified = emailVerificationService.verifyByToken(token);
        return new VerifyEmailResponse(
                true,
                verified.getUsername(),
                verified.getEmail(),
                "Votre adresse email (" + verified.getEmail() + ") a bien été validée !"
        );
    }

    @PostMapping("/resend-verification")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Renvoyer un email de validation d'adresse email (valable 24 h)")
    public ResendVerificationResponse resendVerification(Authentication authentication) {
        AppUser principal = (AppUser) authentication.getPrincipal();
        AppUser user = userRepository.findById(principal.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));

        if (user.isEmailVerified()) {
            return new ResendVerificationResponse(
                    false,
                    true,
                    emailVerificationService.isSmtpConfigured(),
                    null,
                    "Votre adresse email est déjà validée."
            );
        }

        EmailVerificationService.SendResult mailRes = emailVerificationService.issueAndSendVerification(user);
        String msg = mailRes.smtpConfigured()
                ? "Un nouvel email de validation a été envoyé à " + user.getEmail() + " (valable 24 h)."
                : "Mode Démo SMTP : utilisez le lien de validation ci-dessous pour confirmer " + user.getEmail() + ".";
        return new ResendVerificationResponse(true, false, mailRes.smtpConfigured(), mailRes.demoVerificationUrl(), msg);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Se déconnecter et effacer le cookie JWT")
    public void logout(HttpServletResponse response) {
        ResponseCookie expired = ResponseCookie.from(JwtAuthFilter.JWT_COOKIE_NAME, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .sameSite("Lax")
                .maxAge(0)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, expired.toString());
    }

    @PostMapping("/sync-cookie")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Resynchroniser le cookie JWT HttpOnly avec la session active (ex. retour sur compte Admin)")
    public void syncCookie(Authentication authentication, HttpServletResponse response) {
        AppUser user = (AppUser) authentication.getPrincipal();
        String freshToken = jwtService.generateToken(user.getUsername(), user.getRole());
        addJwtCookie(response, freshToken);
    }

    private void addJwtCookie(HttpServletResponse response, String token) {
        ResponseCookie cookie = ResponseCookie.from(JwtAuthFilter.JWT_COOKIE_NAME, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .sameSite("Lax")
                .maxAge(Duration.ofHours(24))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    @GetMapping("/me")
    @Operation(summary = "Récupérer le profil et le rôle de l'utilisateur connecté")
    @SecurityRequirement(name = "bearerAuth")
    public UserProfile me(Authentication authentication) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return new UserProfile(
                user.getUsername(), user.getDisplayName(),
                user.getEmail(), user.getPhone(), user.getCountry(), user.getCountryCode(), user.getRole(),
                user.isPro(), user.getProUntil(), user.isEmailVerified(), null
        );
    }

    @PutMapping("/me")
    @Operation(summary = "Mettre à jour mes informations personnelles (nom affiché, email, téléphone, mot de passe)")
    @SecurityRequirement(name = "bearerAuth")
    public UserProfile updateMe(@RequestBody UpdateProfileRequest req, Authentication authentication) {
        AppUser principal = (AppUser) authentication.getPrincipal();
        AppUser user = userRepository.findById(principal.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));

        String displayName = (req.displayName() == null || req.displayName().isBlank())
                ? user.getUsername()
                : req.displayName().trim();
        String email = req.email() == null ? "" : req.email().trim().toLowerCase();
        String phone = req.phone() == null ? "" : req.phone().trim().replaceAll("[\\s.\\-()]", "");
        String country = (req.country() == null || req.country().isBlank())
                ? (user.getCountry() != null ? user.getCountry() : "France")
                : req.country().trim();
        if (country.length() > 80) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le nom du pays est trop long (80 caractères max).");
        }
        String countryCode = resolveCountryCode(req.countryCode(), country);

        if (!EMAIL_PATTERN.matcher(email).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Veuillez saisir une adresse email valide.");
        }
        if (!PHONE_PATTERN.matcher(phone).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Veuillez saisir un numéro de téléphone valide (8 à 15 chiffres).");
        }
        if (userRepository.existsByEmailIgnoreCaseAndIdNot(email, user.getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cette adresse email est déjà utilisée par un autre compte.");
        }
        if (userRepository.existsByPhoneAndIdNot(phone, user.getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce numéro de téléphone est déjà utilisé par un autre compte.");
        }

        if (req.newPassword() != null && !req.newPassword().isBlank()) {
            if (req.currentPassword() == null || !passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le mot de passe actuel est incorrect.");
            }
            if (req.newPassword().length() < 4) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le nouveau mot de passe doit contenir au moins 4 caractères.");
            }
            user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        }

        boolean emailChanged = user.getEmail() == null || !user.getEmail().equalsIgnoreCase(email);

        user.setDisplayName(displayName);
        user.setEmail(email);
        user.setPhone(phone);
        user.setCountry(country);
        user.setCountryCode(countryCode);
        userRepository.save(user);

        String demoUrl = null;
        if (emailChanged && user.getRole() != Role.ADMIN) {
            EmailVerificationService.SendResult mailRes = emailVerificationService.issueAndSendVerification(user);
            demoUrl = mailRes.demoVerificationUrl();
        }

        return new UserProfile(
                user.getUsername(), user.getDisplayName(),
                user.getEmail(), user.getPhone(), user.getCountry(), user.getCountryCode(), user.getRole(),
                user.isPro(), user.getProUntil(), user.isEmailVerified(), demoUrl
        );
    }
}
