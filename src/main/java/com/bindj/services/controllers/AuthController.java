package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.enums.Role;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.security.JwtService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "Authentification", description = "Inscription (Client / Déposeur d'annonce), connexion et profil")
public class AuthController {

    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthController(
            AppUserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    public record RegisterRequest(String username, String password, String displayName, Role role) {}
    public record LoginRequest(String username, String password) {}
    public record AuthResponse(String token, String username, String displayName, Role role) {}
    public record UserProfile(String username, String displayName, Role role) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Créer un compte Client ou Déposeur d'annonce")
    public AuthResponse register(@RequestBody RegisterRequest req) {
        String username = req.username() == null ? "" : req.username().trim().toLowerCase();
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
        if (password.length() < 4) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le mot de passe doit contenir au moins 4 caractères.");
        }
        if (userRepository.existsByUsernameIgnoreCase(username)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce nom d'utilisateur est déjà pris.");
        }

        AppUser user = new AppUser(username, displayName, passwordEncoder.encode(password), requestedRole);
        userRepository.save(user);

        String token = jwtService.generateToken(user.getUsername(), user.getRole());
        return new AuthResponse(token, user.getUsername(), user.getDisplayName(), user.getRole());
    }

    @PostMapping("/login")
    @Operation(summary = "Se connecter et obtenir un token JWT")
    public AuthResponse login(@RequestBody LoginRequest req) {
        String username = req.username() == null ? "" : req.username().trim().toLowerCase();
        String password = req.password() == null ? "" : req.password();

        AppUser user = userRepository.findByUsernameIgnoreCase(username)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Identifiant ou mot de passe incorrect."));

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Identifiant ou mot de passe incorrect.");
        }

        String token = jwtService.generateToken(user.getUsername(), user.getRole());
        return new AuthResponse(token, user.getUsername(), user.getDisplayName(), user.getRole());
    }

    @GetMapping("/me")
    @Operation(summary = "Récupérer le profil et le rôle de l'utilisateur connecté")
    @SecurityRequirement(name = "bearerAuth")
    public UserProfile me(Authentication authentication) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return new UserProfile(user.getUsername(), user.getDisplayName(), user.getRole());
    }
}
