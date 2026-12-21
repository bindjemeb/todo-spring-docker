package com.bindj.services.payments;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.PaymentTransaction;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.enums.PaymentStatus;
import com.bindj.services.enums.PaymentType;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.repositories.PaymentTransactionRepository;
import com.bindj.services.repositories.ServiceListingRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Service
public class StripePaymentService {

    private static final Logger log = LogManager.getLogger(StripePaymentService.class);

    public static final long PRO_PRICE_CENTS = 1490L;     // 14,90 € / 30 jours
    public static final long BOOST_PRICE_CENTS = 390L;    // 3,90 € / 7 jours
    public static final int COMMISSION_PERCENT = 10;      // 10 % sur les réservations payées
    public static final int FREE_MAX_ACTIVE_ADS = 2;
    public static final int FREE_MAX_PHOTOS = 1;
    public static final int PRO_MAX_PHOTOS = 4;

    private final PaymentTransactionRepository txRepository;
    private final AppUserRepository userRepository;
    private final ServiceListingRepository serviceRepository;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    private final String stripeSecretKey;
    private final String stripeWebhookSecret;
    private final String frontendUrl;

    public StripePaymentService(
            PaymentTransactionRepository txRepository,
            AppUserRepository userRepository,
            ServiceListingRepository serviceRepository,
            ObjectMapper objectMapper,
            @Value("${app.stripe.secret-key:}") String stripeSecretKey,
            @Value("${app.stripe.webhook-secret:}") String stripeWebhookSecret,
            @Value("${app.frontend.url:http://localhost:3000}") String frontendUrl
    ) {
        this.txRepository = txRepository;
        this.userRepository = userRepository;
        this.serviceRepository = serviceRepository;
        this.objectMapper = objectMapper;
        this.stripeSecretKey = stripeSecretKey == null ? "" : stripeSecretKey.trim();
        this.stripeWebhookSecret = stripeWebhookSecret == null ? "" : stripeWebhookSecret.trim();
        this.frontendUrl = frontendUrl.endsWith("/") ? frontendUrl.substring(0, frontendUrl.length() - 1) : frontendUrl;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public boolean isStripeConfigured() {
        return !stripeSecretKey.isBlank();
    }

    public record CheckoutResult(
            Long transactionId,
            PaymentType type,
            long amountCents,
            long platformFeeCents,
            String currency,
            String description,
            boolean demoMode,
            String checkoutUrl,
            String stripeSessionId
    ) {}

    @Transactional
    public CheckoutResult createProCheckout(AppUser user) {
        AppUser managed = userRepository.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));

        return createCheckout(
                managed,
                null,
                PaymentType.PRO_SUBSCRIPTION,
                PRO_PRICE_CENTS,
                PRO_PRICE_CENTS,
                "Abonnement Compte Pro (30 jours — annonces illimitées & 4 photos)"
        );
    }

    @Transactional
    public CheckoutResult createBoostCheckout(AppUser user, Long serviceId) {
        AppUser managed = userRepository.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
        ServiceListing listing = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        boolean isAdmin = managed.getRole() == Role.ADMIN;
        boolean isPublisher = listing.getPublisher().getId().equals(managed.getId());
        if (!isAdmin && !isPublisher) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vous ne pouvez booster que vos propres annonces.");
        }

        return createCheckout(
                managed,
                listing,
                PaymentType.BOOST_LISTING,
                BOOST_PRICE_CENTS,
                BOOST_PRICE_CENTS,
                "Boost « À la une » 7 jours — " + listing.getTitle()
        );
    }

    @Transactional
    public CheckoutResult createBookingCheckout(AppUser user, Long serviceId) {
        AppUser managed = userRepository.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
        ServiceListing listing = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        if (listing.getPublisher().getId().equals(managed.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous ne pouvez pas réserver votre propre annonce.");
        }
        if (listing.getStatus() != ServiceStatus.OPEN) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce service n'est plus disponible.");
        }
        if (listing.getPrice() == null || listing.getPrice().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ce service n'a pas de tarif fixe : utilisez la réservation gratuite.");
        }

        long amountCents = listing.getPrice()
                .multiply(BigDecimal.valueOf(100))
                .setScale(0, RoundingMode.HALF_UP)
                .longValue();
        long feeCents = Math.max(50L, Math.round(amountCents * (COMMISSION_PERCENT / 100.0)));

        return createCheckout(
                managed,
                listing,
                PaymentType.SERVICE_BOOKING,
                amountCents,
                feeCents,
                "Réservation service : " + listing.getTitle()
        );
    }

    private CheckoutResult createCheckout(
            AppUser user,
            ServiceListing listing,
            PaymentType type,
            long amountCents,
            long platformFeeCents,
            String description
    ) {
        PaymentTransaction tx = new PaymentTransaction();
        tx.setUser(user);
        tx.setServiceListing(listing);
        tx.setType(type);
        tx.setStatus(PaymentStatus.PENDING);
        tx.setAmountCents(amountCents);
        tx.setPlatformFeeCents(platformFeeCents);
        tx.setCurrency("eur");
        tx.setDescription(description);
        tx.setCreatedAt(Instant.now());

        if (!isStripeConfigured()) {
            tx.setMode("DEMO");
            tx.setStripeSessionId("demo_" + UUID.randomUUID());
            tx = txRepository.save(tx);
            log.info("[PAYMENT][DEMO] Transaction créée id={} type={} amountCents={} user={}",
                    tx.getId(), type, amountCents, user.getUsername());
            return new CheckoutResult(
                    tx.getId(), type, amountCents, platformFeeCents, "eur", description, true, null, tx.getStripeSessionId()
            );
        }

        // Appel réel à l'API Stripe Checkout Sessions
        tx.setMode("STRIPE");
        tx = txRepository.save(tx);

        try {
            Map<String, String> params = new LinkedHashMap<>();
            params.put("mode", "payment");
            params.put("success_url", frontendUrl + "/services?payment=success&session_id={CHECKOUT_SESSION_ID}");
            params.put("cancel_url", frontendUrl + "/services?payment=canceled");
            params.put("line_items[0][price_data][currency]", "eur");
            params.put("line_items[0][price_data][unit_amount]", String.valueOf(amountCents));
            params.put("line_items[0][price_data][product_data][name]", description);
            params.put("line_items[0][quantity]", "1");
            params.put("metadata[transaction_id]", String.valueOf(tx.getId()));
            params.put("metadata[payment_type]", type.name());
            if (user.getEmail() != null && !user.getEmail().isBlank()) {
                params.put("customer_email", user.getEmail());
            }

            String formBody = buildFormBody(params);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.stripe.com/v1/checkout/sessions"))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + stripeSecretKey)
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(formBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.error("[EXCEPTION][STRIPE_API] HTTP {} body={}", response.statusCode(), response.body());
                tx.setStatus(PaymentStatus.FAILED);
                txRepository.save(tx);
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Erreur Stripe lors de la création du paiement.");
            }

            JsonNode json = objectMapper.readTree(response.body());
            String sessionId = json.path("id").asText();
            String checkoutUrl = json.path("url").asText();

            tx.setStripeSessionId(sessionId);
            txRepository.save(tx);

            log.info("[PAYMENT][STRIPE] Session créée id={} stripeSession={} type={} user={}",
                    tx.getId(), sessionId, type, user.getUsername());
            return new CheckoutResult(
                    tx.getId(), type, amountCents, platformFeeCents, "eur", description, false, checkoutUrl, sessionId
            );
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            log.error("[EXCEPTION][STRIPE_CALL] Échec appel Stripe Checkout", e);
            tx.setStatus(PaymentStatus.FAILED);
            txRepository.save(tx);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Impossible de joindre l'API Stripe.");
        }
    }

    @Transactional
    public PaymentTransaction confirmDemoTransaction(Long transactionId, AppUser currentUser) {
        if (isStripeConfigured()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Le mode démo est désactivé lorsque Stripe est configuré.");
        }
        PaymentTransaction tx = txRepository.findById(transactionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Transaction introuvable."));

        if (!tx.getUser().getId().equals(currentUser.getId()) && currentUser.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cette transaction ne vous appartient pas.");
        }
        return fulfillTransaction(tx);
    }

    @Transactional
    public PaymentTransaction confirmStripeSession(String sessionId, AppUser currentUser) {
        PaymentTransaction tx = txRepository.findByStripeSessionId(sessionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Session de paiement introuvable."));

        if (!tx.getUser().getId().equals(currentUser.getId()) && currentUser.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cette session ne vous appartient pas.");
        }
        if (tx.getStatus() == PaymentStatus.PAID) {
            return tx;
        }
        if (!isStripeConfigured()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Stripe n'est pas configuré.");
        }

        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.stripe.com/v1/checkout/sessions/" + URLEncoder.encode(sessionId, StandardCharsets.UTF_8)))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + stripeSecretKey)
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.error("[EXCEPTION][STRIPE_VERIFY] HTTP {} body={}", response.statusCode(), response.body());
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Impossible de vérifier le paiement auprès de Stripe.");
            }

            JsonNode json = objectMapper.readTree(response.body());
            String paymentStatus = json.path("payment_status").asText();
            if (!"paid".equalsIgnoreCase(paymentStatus)) {
                throw new ResponseStatusException(HttpStatus.PAYMENT_REQUIRED, "Le paiement Stripe n'est pas encore confirmé (" + paymentStatus + ").");
            }
            return fulfillTransaction(tx);
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            log.error("[EXCEPTION][STRIPE_VERIFY] Erreur lors de la vérification Stripe", e);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Erreur lors de la vérification Stripe.");
        }
    }

    @Transactional
    public void handleStripeWebhook(String payload, String signatureHeader) {
        if (!stripeWebhookSecret.isBlank()) {
            verifyStripeSignature(payload, signatureHeader);
        }

        try {
            JsonNode event = objectMapper.readTree(payload);
            String eventType = event.path("type").asText();
            if ("checkout.session.completed".equals(eventType)) {
                String sessionId = event.path("data").path("object").path("id").asText();
                txRepository.findByStripeSessionId(sessionId).ifPresent(this::fulfillTransaction);
            }
        } catch (Exception e) {
            log.error("[EXCEPTION][STRIPE_WEBHOOK] Impossible de traiter le webhook Stripe", e);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Webhook Stripe invalide.");
        }
    }

    private PaymentTransaction fulfillTransaction(PaymentTransaction tx) {
        if (tx.getStatus() == PaymentStatus.PAID) {
            return tx;
        }

        Instant now = Instant.now();
        switch (tx.getType()) {
            case PRO_SUBSCRIPTION -> {
                AppUser u = userRepository.findById(tx.getUser().getId())
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
                Instant base = (u.getProUntil() != null && u.getProUntil().isAfter(now)) ? u.getProUntil() : now;
                u.setProUntil(base.plus(30, ChronoUnit.DAYS));
                userRepository.save(u);
                log.info("[PAYMENT][PAID] Compte Pro activé jusqu'au {} pour user={}", u.getProUntil(), u.getUsername());
            }
            case BOOST_LISTING -> {
                if (tx.getServiceListing() != null) {
                    ServiceListing s = serviceRepository.findById(tx.getServiceListing().getId())
                            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));
                    Instant base = (s.getFeaturedUntil() != null && s.getFeaturedUntil().isAfter(now)) ? s.getFeaturedUntil() : now;
                    s.setFeaturedUntil(base.plus(7, ChronoUnit.DAYS));
                    serviceRepository.save(s);
                    log.info("[PAYMENT][PAID] Boost À la une activé jusqu'au {} sur annonce #{}", s.getFeaturedUntil(), s.getId());
                }
            }
            case SERVICE_BOOKING -> {
                if (tx.getServiceListing() != null) {
                    ServiceListing s = serviceRepository.findById(tx.getServiceListing().getId())
                            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));
                    if (s.getStatus() != ServiceStatus.OPEN) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce service a déjà été réservé entre-temps.");
                    }
                    s.setClient(tx.getUser());
                    s.setStatus(ServiceStatus.RESERVED);
                    serviceRepository.save(s);
                    log.info("[PAYMENT][PAID] Réservation payée sur annonce #{} par user={} (commission={}c)",
                            s.getId(), tx.getUser().getUsername(), tx.getPlatformFeeCents());
                }
            }
        }

        tx.setStatus(PaymentStatus.PAID);
        tx.setPaidAt(now);
        return txRepository.save(tx);
    }

    private void verifyStripeSignature(String payload, String header) {
        if (header == null || header.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "En-tête Stripe-Signature manquant.");
        }
        String timestamp = null;
        String v1Sig = null;
        for (String part : header.split(",")) {
            String[] kv = part.trim().split("=", 2);
            if (kv.length == 2) {
                if ("t".equals(kv[0])) timestamp = kv[1];
                if ("v1".equals(kv[0])) v1Sig = kv[1];
            }
        }
        if (timestamp == null || v1Sig == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Signature Stripe malformée.");
        }
        try {
            String signedPayload = timestamp + "." + payload;
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(stripeWebhookSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] expected = mac.doFinal(signedPayload.getBytes(StandardCharsets.UTF_8));
            byte[] provided = HexFormat.of().parseHex(v1Sig);
            if (!MessageDigest.isEqual(expected, provided)) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Signature Stripe invalide.");
            }
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Échec de vérification de la signature Stripe.");
        }
    }

    private String buildFormBody(Map<String, String> params) {
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> entry : params.entrySet()) {
            if (!sb.isEmpty()) sb.append('&');
            sb.append(URLEncoder.encode(entry.getKey(), StandardCharsets.UTF_8));
            sb.append('=');
            sb.append(URLEncoder.encode(entry.getValue(), StandardCharsets.UTF_8));
        }
        return sb.toString();
    }
}
