package com.bindj.services.payments;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.PaymentTransaction;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.enums.PaymentProvider;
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
    private final String flutterwaveSecretKey;
    private final String flutterwaveWebhookHash;
    private final String frontendUrl;

    public StripePaymentService(
            PaymentTransactionRepository txRepository,
            AppUserRepository userRepository,
            ServiceListingRepository serviceRepository,
            ObjectMapper objectMapper,
            @Value("${app.stripe.secret-key:}") String stripeSecretKey,
            @Value("${app.stripe.webhook-secret:}") String stripeWebhookSecret,
            @Value("${app.flutterwave.secret-key:}") String flutterwaveSecretKey,
            @Value("${app.flutterwave.webhook-hash:}") String flutterwaveWebhookHash,
            @Value("${app.frontend.url:http://localhost:3000}") String frontendUrl
    ) {
        this.txRepository = txRepository;
        this.userRepository = userRepository;
        this.serviceRepository = serviceRepository;
        this.objectMapper = objectMapper;
        this.stripeSecretKey = stripeSecretKey == null ? "" : stripeSecretKey.trim();
        this.stripeWebhookSecret = stripeWebhookSecret == null ? "" : stripeWebhookSecret.trim();
        this.flutterwaveSecretKey = flutterwaveSecretKey == null ? "" : flutterwaveSecretKey.trim();
        this.flutterwaveWebhookHash = flutterwaveWebhookHash == null ? "" : flutterwaveWebhookHash.trim();
        this.frontendUrl = frontendUrl.endsWith("/") ? frontendUrl.substring(0, frontendUrl.length() - 1) : frontendUrl;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public boolean isStripeConfigured() {
        return !stripeSecretKey.isBlank();
    }

    public boolean isFlutterwaveConfigured() {
        return !flutterwaveSecretKey.isBlank();
    }

    public record CheckoutResult(
            Long transactionId,
            PaymentProvider provider,
            PaymentType type,
            long amountCents,
            long platformFeeCents,
            String currency,
            String description,
            boolean demoMode,
            String checkoutUrl,
            String stripeSessionId
    ) {}

    private void requireVerifiedEmail(AppUser user) {
        if (!user.isEmailVerified()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Veuillez valider votre adresse email avant d'effectuer un paiement."
            );
        }
    }

    @Transactional
    public CheckoutResult createProCheckout(AppUser user, PaymentProvider provider) {
        AppUser managed = userRepository.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
        requireVerifiedEmail(managed);

        return createCheckout(
                managed,
                null,
                provider,
                PaymentType.PRO_SUBSCRIPTION,
                PRO_PRICE_CENTS,
                PRO_PRICE_CENTS,
                "Abonnement Compte Pro (30 jours — annonces illimitées & 4 photos)"
        );
    }

    @Transactional
    public CheckoutResult createBoostCheckout(AppUser user, Long serviceId, PaymentProvider provider) {
        AppUser managed = userRepository.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
        requireVerifiedEmail(managed);
        ServiceListing listing = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        boolean isAdmin = managed.getRole() == Role.ADMIN;
        boolean isPublisher = listing.getPublisher().getId().equals(managed.getId());
        if (!isAdmin && !isPublisher) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vous ne pouvez booster que vos propres annonces.");
        }
        if (!listing.isApproved()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Votre annonce doit d'abord être validée par un administrateur avant de pouvoir être boostée.");
        }

        return createCheckout(
                managed,
                listing,
                provider,
                PaymentType.BOOST_LISTING,
                BOOST_PRICE_CENTS,
                BOOST_PRICE_CENTS,
                "Boost « À la une » 7 jours — " + listing.getTitle()
        );
    }

    @Transactional
    public CheckoutResult createBookingCheckout(AppUser user, Long serviceId, PaymentProvider provider, int quantity) {
        AppUser managed = userRepository.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
        requireVerifiedEmail(managed);
        ServiceListing listing = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        if (!listing.isApproved()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cette annonce est en attente de validation par un administrateur.");
        }
        if (listing.getPublisher().getId().equals(managed.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    listing.isArticle() ? "Vous ne pouvez pas acheter votre propre article." : "Vous ne pouvez pas réserver votre propre annonce.");
        }
        if (listing.getStatus() != ServiceStatus.OPEN) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    listing.isArticle() ? "Cet article est épuisé ou vendu." : "Ce service n'est plus disponible.");
        }
        if (listing.getPrice() == null || listing.getPrice().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cette annonce n'a pas de tarif fixe : utilisez la réservation gratuite.");
        }

        int safeQty = listing.isArticle() ? Math.max(1, quantity) : 1;
        if (listing.isArticle()) {
            int available = listing.getStockQuantity() != null ? listing.getStockQuantity() : 1;
            if (safeQty > available) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Stock insuffisant (quantité disponible : " + available + ").");
            }
        }

        long unitCents = listing.getPrice()
                .multiply(BigDecimal.valueOf(100))
                .setScale(0, RoundingMode.HALF_UP)
                .longValue();
        long amountCents = unitCents * safeQty;
        long feeCents = Math.max(50L, Math.round(amountCents * (COMMISSION_PERCENT / 100.0)));

        PaymentType paymentType = listing.isArticle() ? PaymentType.ARTICLE_PURCHASE : PaymentType.SERVICE_BOOKING;
        String desc = listing.isArticle()
                ? (safeQty > 1 ? "Achat article (×" + safeQty + ") : " : "Achat article : ") + listing.getTitle()
                : "Réservation service : " + listing.getTitle();

        return createCheckout(
                managed,
                listing,
                provider,
                paymentType,
                amountCents,
                feeCents,
                safeQty,
                desc
        );
    }

    private CheckoutResult createCheckout(
            AppUser user,
            ServiceListing listing,
            PaymentProvider provider,
            PaymentType type,
            long amountCents,
            long platformFeeCents,
            String description
    ) {
        return createCheckout(user, listing, provider, type, amountCents, platformFeeCents, 1, description);
    }

    private CheckoutResult createCheckout(
            AppUser user,
            ServiceListing listing,
            PaymentProvider provider,
            PaymentType type,
            long amountCents,
            long platformFeeCents,
            int quantity,
            String description
    ) {
        PaymentProvider chosen = provider != null ? provider : PaymentProvider.STRIPE;

        PaymentTransaction tx = new PaymentTransaction();
        tx.setUser(user);
        tx.setServiceListing(listing);
        tx.setProvider(chosen);
        tx.setType(type);
        tx.setStatus(PaymentStatus.PENDING);
        tx.setAmountCents(amountCents);
        tx.setPlatformFeeCents(platformFeeCents);
        tx.setQuantity(quantity);
        tx.setCurrency("eur");
        tx.setDescription(description);
        tx.setCreatedAt(Instant.now());

        if (chosen == PaymentProvider.FLUTTERWAVE) {
            return createFlutterwaveCheckout(tx, user, type, amountCents, platformFeeCents, description);
        }

        if (!isStripeConfigured()) {
            tx.setMode("DEMO");
            tx.setStripeSessionId("demo_stripe_" + UUID.randomUUID());
            tx = txRepository.save(tx);
            log.info("[PAYMENT][DEMO][STRIPE] Transaction créée id={} type={} amountCents={} user={}",
                    tx.getId(), type, amountCents, user.getUsername());
            return new CheckoutResult(
                    tx.getId(), PaymentProvider.STRIPE, type, amountCents, platformFeeCents, "eur", description, true, null, tx.getStripeSessionId()
            );
        }

        // Appel réel à l'API Stripe Checkout Sessions
        tx.setMode("STRIPE");
        tx = txRepository.save(tx);

        try {
            Map<String, String> params = new LinkedHashMap<>();
            params.put("mode", "payment");
            params.put("success_url", frontendUrl + "/services?payment=success&provider=STRIPE&session_id={CHECKOUT_SESSION_ID}");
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
                    tx.getId(), PaymentProvider.STRIPE, type, amountCents, platformFeeCents, "eur", description, false, checkoutUrl, sessionId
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

    private CheckoutResult createFlutterwaveCheckout(
            PaymentTransaction tx,
            AppUser user,
            PaymentType type,
            long amountCents,
            long platformFeeCents,
            String description
    ) {
        if (!isFlutterwaveConfigured()) {
            tx.setMode("DEMO");
            tx.setStripeSessionId("demo_flw_" + UUID.randomUUID());
            tx = txRepository.save(tx);
            log.info("[PAYMENT][DEMO][FLUTTERWAVE] Transaction créée id={} type={} amountCents={} user={}",
                    tx.getId(), type, amountCents, user.getUsername());
            return new CheckoutResult(
                    tx.getId(), PaymentProvider.FLUTTERWAVE, type, amountCents, platformFeeCents, "eur", description, true, null, tx.getStripeSessionId()
            );
        }

        // Appel réel à l'API Flutterwave Standard v3
        String txRef = "flw_" + UUID.randomUUID();
        tx.setMode("FLUTTERWAVE");
        tx.setStripeSessionId(txRef);
        tx = txRepository.save(tx);

        try {
            Map<String, Object> customer = new LinkedHashMap<>();
            customer.put("email", (user.getEmail() != null && !user.getEmail().isBlank())
                    ? user.getEmail()
                    : user.getUsername() + "@services-hub.local");
            customer.put("phonenumber", user.getPhone() != null ? user.getPhone() : "");
            customer.put("name", user.getDisplayName());

            Map<String, Object> customizations = new LinkedHashMap<>();
            customizations.put("title", "MonServingHub");
            customizations.put("description", description);

            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("transaction_id", tx.getId());
            meta.put("payment_type", type.name());
            meta.put("country", user.getCountry() != null ? user.getCountry() : "France");
            meta.put("country_code", user.getCountryCode() != null ? user.getCountryCode() : "FR");

            Map<String, Object> body = new LinkedHashMap<>();
            body.put("tx_ref", txRef);
            body.put("amount", BigDecimal.valueOf(amountCents, 2));
            body.put("currency", "EUR");
            body.put("redirect_url", frontendUrl + "/services?payment=success&provider=FLUTTERWAVE");
            body.put("payment_options", "card,mobilemoneyfranco,mobilemoneycm,mpesa,ussd,banktransfer");
            body.put("customer", customer);
            body.put("customizations", customizations);
            body.put("meta", meta);

            String jsonBody = objectMapper.writeValueAsString(body);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.flutterwave.com/v3/payments"))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + flutterwaveSecretKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.error("[EXCEPTION][FLUTTERWAVE_API] HTTP {} body={}", response.statusCode(), response.body());
                tx.setStatus(PaymentStatus.FAILED);
                txRepository.save(tx);
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Erreur Flutterwave lors de la création du paiement.");
            }

            JsonNode json = objectMapper.readTree(response.body());
            String checkoutUrl = json.path("data").path("link").asText();
            if (checkoutUrl == null || checkoutUrl.isBlank()) {
                log.error("[EXCEPTION][FLUTTERWAVE_API] Lien de paiement absent dans la réponse : {}", response.body());
                tx.setStatus(PaymentStatus.FAILED);
                txRepository.save(tx);
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Réponse Flutterwave invalide (lien de paiement manquant).");
            }

            log.info("[PAYMENT][FLUTTERWAVE] Session créée id={} txRef={} type={} user={}",
                    tx.getId(), txRef, type, user.getUsername());
            return new CheckoutResult(
                    tx.getId(), PaymentProvider.FLUTTERWAVE, type, amountCents, platformFeeCents, "eur", description, false, checkoutUrl, txRef
            );
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            log.error("[EXCEPTION][FLUTTERWAVE_CALL] Échec appel Flutterwave v3", e);
            tx.setStatus(PaymentStatus.FAILED);
            txRepository.save(tx);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Impossible de joindre l'API Flutterwave.");
        }
    }

    @Transactional
    public PaymentTransaction confirmDemoTransaction(Long transactionId, AppUser currentUser) {
        PaymentTransaction tx = txRepository.findById(transactionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Transaction introuvable."));

        boolean providerConfigured = tx.getProvider() == PaymentProvider.FLUTTERWAVE
                ? isFlutterwaveConfigured()
                : isStripeConfigured();
        if (providerConfigured) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Le mode démo est désactivé lorsque " + tx.getProvider().name() + " est configuré.");
        }

        if (!tx.getUser().getId().equals(currentUser.getId()) && currentUser.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cette transaction ne vous appartient pas.");
        }
        return fulfillTransaction(tx);
    }

    @Transactional
    public PaymentTransaction confirmFlutterwaveTransaction(String flwTransactionId, String txRef, AppUser currentUser) {
        PaymentTransaction tx = txRepository.findByStripeSessionId(txRef)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Transaction Flutterwave introuvable."));

        if (!tx.getUser().getId().equals(currentUser.getId()) && currentUser.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cette transaction ne vous appartient pas.");
        }
        if (tx.getStatus() == PaymentStatus.PAID) {
            return tx;
        }
        if (!isFlutterwaveConfigured()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Flutterwave n'est pas configuré.");
        }

        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.flutterwave.com/v3/transactions/"
                            + URLEncoder.encode(flwTransactionId, StandardCharsets.UTF_8) + "/verify"))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + flutterwaveSecretKey)
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.error("[EXCEPTION][FLUTTERWAVE_VERIFY] HTTP {} body={}", response.statusCode(), response.body());
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Impossible de vérifier le paiement auprès de Flutterwave.");
            }

            JsonNode data = objectMapper.readTree(response.body()).path("data");
            String flwStatus = data.path("status").asText();
            String returnedRef = data.path("tx_ref").asText();
            if (!"successful".equalsIgnoreCase(flwStatus) || !txRef.equals(returnedRef)) {
                throw new ResponseStatusException(HttpStatus.PAYMENT_REQUIRED,
                        "Le paiement Flutterwave n'est pas confirmé (" + flwStatus + ").");
            }
            String flwId = data.path("id").asText();
            if (flwId != null && !flwId.isBlank()) {
                tx.setProviderPaymentId(flwId);
            }
            return fulfillTransaction(tx);
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            log.error("[EXCEPTION][FLUTTERWAVE_VERIFY] Erreur vérification Flutterwave", e);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Erreur lors de la vérification Flutterwave.");
        }
    }

    @Transactional
    public void handleFlutterwaveWebhook(String payload, String verifHash) {
        if (!flutterwaveWebhookHash.isBlank()) {
            if (verifHash == null || !MessageDigest.isEqual(
                    flutterwaveWebhookHash.getBytes(StandardCharsets.UTF_8),
                    verifHash.getBytes(StandardCharsets.UTF_8))) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "En-tête verif-hash Flutterwave invalide.");
            }
        }

        try {
            JsonNode root = objectMapper.readTree(payload);
            String event = root.path("event").asText();
            JsonNode data = root.path("data");
            if ("charge.completed".equalsIgnoreCase(event)
                    && "successful".equalsIgnoreCase(data.path("status").asText())) {
                String txRef = data.path("tx_ref").asText();
                String flwId = data.path("id").asText();
                txRepository.findByStripeSessionId(txRef).ifPresent(tx -> {
                    if (flwId != null && !flwId.isBlank()) {
                        tx.setProviderPaymentId(flwId);
                    }
                    fulfillTransaction(tx);
                });
            }
        } catch (Exception e) {
            log.error("[EXCEPTION][FLUTTERWAVE_WEBHOOK] Impossible de traiter le webhook Flutterwave", e);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Webhook Flutterwave invalide.");
        }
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
            String paymentIntent = json.path("payment_intent").asText();
            if (paymentIntent != null && !paymentIntent.isBlank()) {
                tx.setProviderPaymentId(paymentIntent);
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
                JsonNode obj = event.path("data").path("object");
                String sessionId = obj.path("id").asText();
                String paymentIntent = obj.path("payment_intent").asText();
                txRepository.findByStripeSessionId(sessionId).ifPresent(tx -> {
                    if (paymentIntent != null && !paymentIntent.isBlank()) {
                        tx.setProviderPaymentId(paymentIntent);
                    }
                    fulfillTransaction(tx);
                });
            }
        } catch (Exception e) {
            log.error("[EXCEPTION][STRIPE_WEBHOOK] Impossible de traiter le webhook Stripe", e);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Webhook Stripe invalide.");
        }
    }

    @Transactional
    public PaymentTransaction cancelPendingTransaction(Long transactionId, AppUser currentUser) {
        PaymentTransaction tx = txRepository.findById(transactionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Transaction introuvable."));

        boolean isAdmin = currentUser.getRole() == Role.ADMIN;
        if (!isAdmin && !tx.getUser().getId().equals(currentUser.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vous ne pouvez annuler que vos propres paiements en attente.");
        }
        if (tx.getStatus() == PaymentStatus.CANCELED) {
            return tx;
        }
        if (tx.getStatus() != PaymentStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Seul un paiement en attente (PENDING) peut être annulé directement. Pour un paiement encaissé, utilisez le remboursement Admin.");
        }

        tx.setStatus(PaymentStatus.CANCELED);
        tx.setCancelReason("Annulé par @" + currentUser.getUsername());
        log.info("[PAYMENT][CANCELED] Transaction id={} annulée par user={}", tx.getId(), currentUser.getUsername());
        return txRepository.save(tx);
    }

    @Transactional
    public PaymentTransaction refundPaidTransaction(Long transactionId, AppUser adminUser, String reason) {
        if (adminUser.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Seul l'administrateur peut rembourser un paiement encaissé.");
        }

        PaymentTransaction tx = txRepository.findById(transactionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Transaction introuvable."));

        if (tx.getStatus() == PaymentStatus.REFUNDED) {
            return tx;
        }
        if (tx.getStatus() != PaymentStatus.PAID) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Seul un paiement déjà encaissé (PAID) peut être remboursé.");
        }

        // Appel API de remboursement réel si la transaction n'était pas en mode DEMO
        if ("STRIPE".equalsIgnoreCase(tx.getMode()) && isStripeConfigured()) {
            triggerStripeRefund(tx);
        } else if ("FLUTTERWAVE".equalsIgnoreCase(tx.getMode()) && isFlutterwaveConfigured()) {
            triggerFlutterwaveRefund(tx);
        }

        // Réversion métier automatique (Réservation / Boost À la une / Compte Pro)
        switch (tx.getType()) {
            case SERVICE_BOOKING -> {
                if (tx.getServiceListing() != null) {
                    serviceRepository.findById(tx.getServiceListing().getId()).ifPresent(s -> {
                        if (s.getStatus() == ServiceStatus.RESERVED
                                && s.getClient() != null
                                && s.getClient().getId().equals(tx.getUser().getId())) {
                            s.setClient(null);
                            s.setStatus(ServiceStatus.OPEN);
                            serviceRepository.save(s);
                            log.info("[PAYMENT][REFUND] Annonce #{} remise à OPEN suite au remboursement tx={}", s.getId(), tx.getId());
                        }
                    });
                }
            }
            case ARTICLE_PURCHASE -> {
                if (tx.getServiceListing() != null) {
                    serviceRepository.findById(tx.getServiceListing().getId()).ifPresent(s -> {
                        int current = s.getStockQuantity() != null ? s.getStockQuantity() : 0;
                        s.setStockQuantity(current + tx.getQuantity());
                        s.setStatus(ServiceStatus.OPEN);
                        serviceRepository.save(s);
                        log.info("[PAYMENT][REFUND] Stock restauré (+{}) sur article #{} suite au remboursement tx={}",
                                tx.getQuantity(), s.getId(), tx.getId());
                    });
                }
            }
            case BOOST_LISTING -> {
                if (tx.getServiceListing() != null) {
                    serviceRepository.findById(tx.getServiceListing().getId()).ifPresent(s -> {
                        s.setFeaturedUntil(null);
                        serviceRepository.save(s);
                        log.info("[PAYMENT][REFUND] Boost À la une retiré sur annonce #{} suite au remboursement tx={}", s.getId(), tx.getId());
                    });
                }
            }
            case PRO_SUBSCRIPTION -> {
                userRepository.findById(tx.getUser().getId()).ifPresent(u -> {
                    if (u.getRole() != Role.ADMIN) {
                        u.setProUntil(null);
                        userRepository.save(u);
                        log.info("[PAYMENT][REFUND] Compte Pro révoqué pour user={} suite au remboursement tx={}", u.getUsername(), tx.getId());
                    }
                });
            }
        }

        String finalReason = (reason != null && !reason.isBlank())
                ? reason.trim()
                : "Remboursé par l'administrateur @" + adminUser.getUsername();
        if (finalReason.length() > 250) {
            finalReason = finalReason.substring(0, 250);
        }

        tx.setStatus(PaymentStatus.REFUNDED);
        tx.setRefundedAt(Instant.now());
        tx.setCancelReason(finalReason);
        log.info("[PAYMENT][REFUNDED] Transaction id={} remboursée ({}c) par admin={} motif={}",
                tx.getId(), tx.getAmountCents(), adminUser.getUsername(), finalReason);
        return txRepository.save(tx);
    }

    private void triggerStripeRefund(PaymentTransaction tx) {
        try {
            String paymentIntent = tx.getProviderPaymentId();
            if ((paymentIntent == null || paymentIntent.isBlank()) && tx.getStripeSessionId() != null) {
                HttpRequest getReq = HttpRequest.newBuilder()
                        .uri(URI.create("https://api.stripe.com/v1/checkout/sessions/"
                                + URLEncoder.encode(tx.getStripeSessionId(), StandardCharsets.UTF_8)))
                        .timeout(Duration.ofSeconds(15))
                        .header("Authorization", "Bearer " + stripeSecretKey)
                        .GET()
                        .build();
                HttpResponse<String> getRes = httpClient.send(getReq, HttpResponse.BodyHandlers.ofString());
                if (getRes.statusCode() >= 200 && getRes.statusCode() < 300) {
                    paymentIntent = objectMapper.readTree(getRes.body()).path("payment_intent").asText();
                    tx.setProviderPaymentId(paymentIntent);
                }
            }
            if (paymentIntent == null || paymentIntent.isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "Impossible de retrouver le payment_intent Stripe pour rembourser cette transaction.");
            }

            String formBody = buildFormBody(Map.of("payment_intent", paymentIntent));
            HttpRequest refundReq = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.stripe.com/v1/refunds"))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + stripeSecretKey)
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(formBody))
                    .build();

            HttpResponse<String> refundRes = httpClient.send(refundReq, HttpResponse.BodyHandlers.ofString());
            if (refundRes.statusCode() < 200 || refundRes.statusCode() >= 300) {
                log.error("[EXCEPTION][STRIPE_REFUND] HTTP {} body={}", refundRes.statusCode(), refundRes.body());
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Erreur Stripe lors du remboursement.");
            }
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            log.error("[EXCEPTION][STRIPE_REFUND] Échec appel remboursement Stripe", e);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Impossible de joindre l'API Stripe pour le remboursement.");
        }
    }

    private void triggerFlutterwaveRefund(PaymentTransaction tx) {
        String flwId = tx.getProviderPaymentId();
        if (flwId == null || flwId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Identifiant transaction Flutterwave manquant pour effectuer le remboursement automatique.");
        }
        try {
            String jsonBody = objectMapper.writeValueAsString(Map.of(
                    "amount", BigDecimal.valueOf(tx.getAmountCents(), 2)
            ));
            HttpRequest refundReq = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.flutterwave.com/v3/transactions/"
                            + URLEncoder.encode(flwId, StandardCharsets.UTF_8) + "/refund"))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + flutterwaveSecretKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();

            HttpResponse<String> refundRes = httpClient.send(refundReq, HttpResponse.BodyHandlers.ofString());
            if (refundRes.statusCode() < 200 || refundRes.statusCode() >= 300) {
                log.error("[EXCEPTION][FLUTTERWAVE_REFUND] HTTP {} body={}", refundRes.statusCode(), refundRes.body());
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Erreur Flutterwave lors du remboursement.");
            }
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            log.error("[EXCEPTION][FLUTTERWAVE_REFUND] Échec appel remboursement Flutterwave", e);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Impossible de joindre l'API Flutterwave pour le remboursement.");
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
            case ARTICLE_PURCHASE -> {
                if (tx.getServiceListing() != null) {
                    ServiceListing s = serviceRepository.findById(tx.getServiceListing().getId())
                            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Article introuvable."));
                    int available = s.getStockQuantity() != null ? s.getStockQuantity() : 1;
                    int qty = tx.getQuantity();
                    if (s.getStatus() != ServiceStatus.OPEN || available < qty) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "Stock insuffisant pour finaliser l'achat.");
                    }
                    int remaining = available - qty;
                    s.setStockQuantity(remaining);
                    s.setClient(tx.getUser());
                    if (remaining <= 0) {
                        s.setStatus(ServiceStatus.COMPLETED);
                    }
                    serviceRepository.save(s);
                    log.info("[PAYMENT][PAID] Achat article #{} (qty={}, restant={}) par user={} (commission={}c)",
                            s.getId(), qty, remaining, tx.getUser().getUsername(), tx.getPlatformFeeCents());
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
