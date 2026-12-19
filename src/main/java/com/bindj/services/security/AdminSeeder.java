package com.bindj.services.security;

import com.bindj.services.entities.AppUser;
import com.bindj.services.enums.Role;
import com.bindj.services.repositories.AppUserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

@Component
public class AdminSeeder implements CommandLineRunner {

    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final String adminUsername;
    private final String adminPassword;
    private final String adminEmail;
    private final String adminPhone;

    public AdminSeeder(
            AppUserRepository userRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.admin.username:admin}") String adminUsername,
            @Value("${app.admin.password:admin123}") String adminPassword,
            @Value("${app.admin.email:admin@services-hub.local}") String adminEmail,
            @Value("${app.admin.phone:+33600000000}") String adminPhone
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.adminUsername = adminUsername;
        this.adminPassword = adminPassword;
        this.adminEmail = adminEmail;
        this.adminPhone = adminPhone;
    }

    @Override
    public void run(String... args) {
        String normalized = adminUsername.trim().toLowerCase();
        String email = adminEmail.trim().toLowerCase();
        String phone = adminPhone.replaceAll("[\\s.\\-()]", "");

        userRepository.findByUsernameIgnoreCase(normalized).ifPresentOrElse(existing -> {
            boolean changed = false;
            if (existing.getEmail() == null && !userRepository.existsByEmailIgnoreCase(email)) {
                existing.setEmail(email);
                changed = true;
            }
            if (existing.getPhone() == null && !userRepository.existsByPhone(phone)) {
                existing.setPhone(phone);
                changed = true;
            }
            if (changed) {
                userRepository.save(existing);
            }
        }, () -> {
            AppUser admin = new AppUser(
                    normalized,
                    "Administrateur",
                    email,
                    phone,
                    passwordEncoder.encode(adminPassword),
                    Role.ADMIN
            );
            userRepository.save(admin);
        });
    }
}
