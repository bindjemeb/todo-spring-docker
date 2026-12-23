package com.bindj.services.entities;

import com.bindj.services.enums.Role;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "users")
public class AppUser {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 64)
    private String username;

    @Column(nullable = false, length = 100)
    private String displayName;

    @Column(unique = true, length = 160)
    private String email;

    @Column(unique = true, length = 30)
    private String phone;

    @Column(length = 80)
    private String country;

    @Column(length = 8)
    private String countryCode;

    @JsonIgnore
    @Column(nullable = false)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private Role role = Role.CLIENT;

    @Column
    private Instant proUntil;

    @Column
    private Boolean emailVerified;

    @JsonIgnore
    @Column(length = 128)
    private String emailVerificationToken;

    @JsonIgnore
    @Column
    private Instant emailVerificationExpiresAt;

    @Column
    private Instant emailVerifiedAt;

    public AppUser() {
    }

    public AppUser(
            String username,
            String displayName,
            String email,
            String phone,
            String passwordHash,
            Role role
    ) {
        this.username = username;
        this.displayName = displayName;
        this.email = email;
        this.phone = phone;
        this.passwordHash = passwordHash;
        this.role = role != null ? role : Role.CLIENT;
    }

    public Long getId() {
        return id;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getCountry() {
        return country;
    }

    public void setCountry(String country) {
        this.country = country;
    }

    public String getCountryCode() {
        return countryCode;
    }

    public void setCountryCode(String countryCode) {
        this.countryCode = countryCode;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public Role getRole() {
        return role != null ? role : Role.CLIENT;
    }

    public void setRole(Role role) {
        this.role = role != null ? role : Role.CLIENT;
    }

    public Instant getProUntil() {
        return proUntil;
    }

    public void setProUntil(Instant proUntil) {
        this.proUntil = proUntil;
    }

    public boolean isPro() {
        return getRole() == Role.ADMIN || (proUntil != null && proUntil.isAfter(Instant.now()));
    }

    public boolean isEmailVerified() {
        return getRole() == Role.ADMIN || Boolean.TRUE.equals(emailVerified);
    }

    public Boolean getEmailVerifiedRaw() {
        return emailVerified;
    }

    public void setEmailVerified(Boolean emailVerified) {
        this.emailVerified = emailVerified;
    }

    public String getEmailVerificationToken() {
        return emailVerificationToken;
    }

    public void setEmailVerificationToken(String emailVerificationToken) {
        this.emailVerificationToken = emailVerificationToken;
    }

    public Instant getEmailVerificationExpiresAt() {
        return emailVerificationExpiresAt;
    }

    public void setEmailVerificationExpiresAt(Instant emailVerificationExpiresAt) {
        this.emailVerificationExpiresAt = emailVerificationExpiresAt;
    }

    public Instant getEmailVerifiedAt() {
        return emailVerifiedAt;
    }

    public void setEmailVerifiedAt(Instant emailVerifiedAt) {
        this.emailVerifiedAt = emailVerifiedAt;
    }
}
