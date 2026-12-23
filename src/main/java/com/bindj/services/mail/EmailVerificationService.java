package com.bindj.services.mail;

import com.bindj.services.entities.AppUser;
import com.bindj.services.repositories.AppUserRepository;
import jakarta.mail.internet.MimeMessage;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.Properties;

@Service
public class EmailVerificationService {

    private static final Logger log = LogManager.getLogger(EmailVerificationService.class);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    public static final int TOKEN_VALIDITY_HOURS = 24;

    private final AppUserRepository userRepository;
    private final String mailHost;
    private final int mailPort;
    private final String mailUsername;
    private final String mailPassword;
    private final String mailFrom;
    private final boolean mailSsl;
    private final String frontendUrl;

    public EmailVerificationService(
            AppUserRepository userRepository,
            @Value("${app.mail.host:}") String mailHost,
            @Value("${app.mail.port:587}") int mailPort,
            @Value("${app.mail.username:}") String mailUsername,
            @Value("${app.mail.password:}") String mailPassword,
            @Value("${app.mail.from:no-reply@monservinghub.fr}") String mailFrom,
            @Value("${app.mail.ssl:false}") boolean mailSsl,
            @Value("${app.frontend.url:http://localhost:3000}") String frontendUrl
    ) {
        this.userRepository = userRepository;
        this.mailHost = mailHost == null ? "" : mailHost.trim();
        this.mailPort = mailPort;
        this.mailUsername = mailUsername == null ? "" : mailUsername.trim();
        this.mailPassword = mailPassword == null ? "" : mailPassword;
        this.mailFrom = (mailFrom == null || mailFrom.isBlank()) ? "no-reply@monservinghub.fr" : mailFrom.trim();
        this.mailSsl = mailSsl;
        this.frontendUrl = frontendUrl.endsWith("/") ? frontendUrl.substring(0, frontendUrl.length() - 1) : frontendUrl;
    }

    public boolean isSmtpConfigured() {
        return !mailHost.isBlank() && !mailUsername.isBlank();
    }

    public record SendResult(boolean smtpConfigured, String demoVerificationUrl) {}

    @Transactional
    public SendResult issueAndSendVerification(AppUser user) {
        byte[] raw = new byte[32];
        SECURE_RANDOM.nextBytes(raw);
        String token = HexFormat.of().formatHex(raw);

        user.setEmailVerified(false);
        user.setEmailVerificationToken(token);
        user.setEmailVerificationExpiresAt(Instant.now().plus(TOKEN_VALIDITY_HOURS, ChronoUnit.HOURS));
        user.setEmailVerifiedAt(null);
        userRepository.save(user);

        String verifyUrl = frontendUrl + "/verifier-email?token=" + token;

        if (!isSmtpConfigured()) {
            log.info("[MAIL][DEMO] Lien de validation email pour @{} ({}) : {}",
                    user.getUsername(), user.getEmail(), verifyUrl);
            return new SendResult(false, verifyUrl);
        }

        try {
            JavaMailSenderImpl sender = new JavaMailSenderImpl();
            sender.setHost(mailHost);
            sender.setPort(mailPort);
            sender.setUsername(mailUsername);
            sender.setPassword(mailPassword);
            sender.setDefaultEncoding(StandardCharsets.UTF_8.name());

            Properties props = sender.getJavaMailProperties();
            props.put("mail.smtp.auth", "true");
            if (mailSsl || mailPort == 465) {
                props.put("mail.smtp.ssl.enable", "true");
            } else {
                props.put("mail.smtp.starttls.enable", "true");
            }
            props.put("mail.smtp.connectiontimeout", "10000");
            props.put("mail.smtp.timeout", "10000");

            MimeMessage mime = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mime, false, StandardCharsets.UTF_8.name());
            helper.setFrom(mailFrom);
            helper.setTo(user.getEmail());
            helper.setSubject("MonServingHub — Confirmez votre adresse email");
            String html = """
                    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;">
                      <h2 style="color:#8f621e;margin-top:0;">Bienvenue sur MonServingHub !</h2>
                      <p>Bonjour <strong>%s</strong>,</p>
                      <p>Pour sécuriser votre compte et activer la publication d'annonces, les réservations, les achats et la messagerie, veuillez confirmer votre adresse email en cliquant sur le bouton ci-dessous :</p>
                      <p style="margin:24px 0;">
                        <a href="%s" style="display:inline-block;padding:12px 22px;background:#8f621e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">
                          Confirmer mon adresse email
                        </a>
                      </p>
                      <p style="font-size:13px;color:#64748b;">Ce lien est valable 24 heures. Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br/>%s</p>
                    </div>
                    """.formatted(escapeHtml(user.getDisplayName()), verifyUrl, verifyUrl);
            helper.setText(html, true);
            sender.send(mime);

            log.info("[MAIL][SMTP] Email de validation envoyé à {} (user=@{})", user.getEmail(), user.getUsername());
            return new SendResult(true, null);
        } catch (Exception e) {
            log.error("[EXCEPTION][MAIL_SEND] Impossible d'envoyer l'email de validation à {} (user=@{})",
                    user.getEmail(), user.getUsername(), e);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Impossible d'envoyer l'email de validation via le serveur SMTP configuré.");
        }
    }

    @Transactional
    public AppUser verifyByToken(String token) {
        if (token == null || token.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Jeton de validation email manquant.");
        }
        AppUser user = userRepository.findByEmailVerificationToken(token.trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Lien de validation invalide ou déjà utilisé."));

        if (user.getEmailVerificationExpiresAt() != null
                && user.getEmailVerificationExpiresAt().isBefore(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.GONE,
                    "Ce lien de validation a expiré (valable 24 h). Connectez-vous pour renvoyer un nouvel email.");
        }

        user.setEmailVerified(true);
        user.setEmailVerifiedAt(Instant.now());
        user.setEmailVerificationToken(null);
        user.setEmailVerificationExpiresAt(null);
        AppUser saved = userRepository.save(user);
        log.info("[AUTH][EMAIL_VERIFIED] Email {} validé pour user=@{}", saved.getEmail(), saved.getUsername());
        return saved;
    }

    @Transactional
    public AppUser markVerifiedByAdmin(AppUser target, AppUser admin) {
        target.setEmailVerified(true);
        target.setEmailVerifiedAt(Instant.now());
        target.setEmailVerificationToken(null);
        target.setEmailVerificationExpiresAt(null);
        AppUser saved = userRepository.save(target);
        log.info("[AUDIT][EMAIL_VERIFIED_ADMIN] Admin @{} a validé manuellement l'email de @{}",
                admin.getUsername(), saved.getUsername());
        return saved;
    }

    private String escapeHtml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
