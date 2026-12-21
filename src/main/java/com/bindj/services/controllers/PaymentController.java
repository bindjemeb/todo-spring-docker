package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.PaymentTransaction;
import com.bindj.services.enums.PaymentProvider;
import com.bindj.services.enums.PaymentStatus;
import com.bindj.services.enums.PaymentType;
import com.bindj.services.payments.StripePaymentService;
import com.bindj.services.repositories.PaymentTransactionRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/payments")
@Tag(name = "Paiements & Monétisation (Stripe + Flutterwave)", description = "Compte Pro, Boost À la une, réservations payées et revenus")
public class PaymentController {

    private final StripePaymentService paymentService;
    private final PaymentTransactionRepository txRepository;

    public PaymentController(
            StripePaymentService paymentService,
            PaymentTransactionRepository txRepository
    ) {
        this.paymentService = paymentService;
        this.txRepository = txRepository;
    }

    public record PaymentDto(
            Long id,
            String username,
            String displayName,
            Long serviceId,
            String serviceTitle,
            PaymentProvider provider,
            PaymentType type,
            PaymentStatus status,
            long amountCents,
            long platformFeeCents,
            String currency,
            String mode,
            String description,
            Instant createdAt,
            Instant paidAt
    ) {
        public static PaymentDto from(PaymentTransaction tx) {
            return new PaymentDto(
                    tx.getId(),
                    tx.getUser().getUsername(),
                    tx.getUser().getDisplayName(),
                    tx.getServiceListing() != null ? tx.getServiceListing().getId() : null,
                    tx.getServiceListing() != null ? tx.getServiceListing().getTitle() : null,
                    tx.getProvider(),
                    tx.getType(),
                    tx.getStatus(),
                    tx.getAmountCents(),
                    tx.getPlatformFeeCents(),
                    tx.getCurrency(),
                    tx.getMode(),
                    tx.getDescription(),
                    tx.getCreatedAt(),
                    tx.getPaidAt()
            );
        }
    }

    public record RevenueSummaryDto(
            long totalPlatformRevenueCents,
            long proRevenueCents,
            long boostRevenueCents,
            long bookingCommissionCents,
            long totalGrossVolumeCents,
            long paidCount,
            List<PaymentDto> recentTransactions
    ) {}

    @GetMapping("/config")
    @Operation(summary = "Tarifs, limites Gratuit/Pro et statut Stripe & Flutterwave")
    public Map<String, Object> config() {
        return Map.of(
                "stripeConfigured", paymentService.isStripeConfigured(),
                "flutterwaveConfigured", paymentService.isFlutterwaveConfigured(),
                "providers", List.of(PaymentProvider.STRIPE.name(), PaymentProvider.FLUTTERWAVE.name()),
                "proPriceCents", StripePaymentService.PRO_PRICE_CENTS,
                "boostPriceCents", StripePaymentService.BOOST_PRICE_CENTS,
                "commissionPercent", StripePaymentService.COMMISSION_PERCENT,
                "freeMaxActiveAds", StripePaymentService.FREE_MAX_ACTIVE_ADS,
                "freeMaxPhotos", StripePaymentService.FREE_MAX_PHOTOS,
                "proMaxPhotos", StripePaymentService.PRO_MAX_PHOTOS
        );
    }

    @PostMapping("/checkout/pro")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Passer au Compte Pro (14,90 € / 30 jours) via Stripe ou Flutterwave")
    public StripePaymentService.CheckoutResult checkoutPro(
            @RequestParam(value = "provider", defaultValue = "STRIPE") PaymentProvider provider,
            Authentication authentication
    ) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return paymentService.createProCheckout(user, provider);
    }

    @PostMapping("/checkout/boost/{serviceId}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Booster une annonce « À la une » (3,90 € / 7 jours) via Stripe ou Flutterwave")
    public StripePaymentService.CheckoutResult checkoutBoost(
            @PathVariable Long serviceId,
            @RequestParam(value = "provider", defaultValue = "STRIPE") PaymentProvider provider,
            Authentication authentication
    ) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return paymentService.createBoostCheckout(user, serviceId, provider);
    }

    @PostMapping("/checkout/booking/{serviceId}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Payer et réserver un service via Stripe ou Flutterwave (10 % de commission plateforme)")
    public StripePaymentService.CheckoutResult checkoutBooking(
            @PathVariable Long serviceId,
            @RequestParam(value = "provider", defaultValue = "STRIPE") PaymentProvider provider,
            Authentication authentication
    ) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return paymentService.createBookingCheckout(user, serviceId, provider);
    }

    @PostMapping("/demo-confirm/{transactionId}")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Confirmer un paiement en mode démo (Stripe ou Flutterwave)")
    public PaymentDto confirmDemo(
            @PathVariable Long transactionId,
            Authentication authentication
    ) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return PaymentDto.from(paymentService.confirmDemoTransaction(transactionId, user));
    }

    @PostMapping("/confirm")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Vérifier et activer une session Stripe Checkout après redirection")
    public PaymentDto confirmStripe(
            @RequestParam("sessionId") String sessionId,
            Authentication authentication
    ) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return PaymentDto.from(paymentService.confirmStripeSession(sessionId, user));
    }

    @PostMapping("/confirm/flutterwave")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Vérifier et activer un paiement Flutterwave après redirection")
    public PaymentDto confirmFlutterwave(
            @RequestParam("transactionId") String transactionId,
            @RequestParam("txRef") String txRef,
            Authentication authentication
    ) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return PaymentDto.from(paymentService.confirmFlutterwaveTransaction(transactionId, txRef, user));
    }

    @PostMapping("/webhook")
    @Operation(summary = "Webhook officiel Stripe (checkout.session.completed)")
    public ResponseEntity<Map<String, Boolean>> stripeWebhook(
            @RequestBody String payload,
            @RequestHeader(value = "Stripe-Signature", required = false) String signature
    ) {
        paymentService.handleStripeWebhook(payload, signature);
        return ResponseEntity.ok(Map.of("received", true));
    }

    @PostMapping("/webhook/flutterwave")
    @Operation(summary = "Webhook officiel Flutterwave (charge.completed)")
    public ResponseEntity<Map<String, Boolean>> flutterwaveWebhook(
            @RequestBody String payload,
            @RequestHeader(value = "verif-hash", required = false) String verifHash
    ) {
        paymentService.handleFlutterwaveWebhook(payload, verifHash);
        return ResponseEntity.ok(Map.of("received", true));
    }

    @GetMapping("/my-history")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Historique de mes paiements")
    public List<PaymentDto> myHistory(Authentication authentication) {
        AppUser user = (AppUser) authentication.getPrincipal();
        return txRepository.findByUserOrderByCreatedAtDesc(user)
                .stream()
                .map(PaymentDto::from)
                .toList();
    }

    @GetMapping("/admin/revenue")
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Tableau de bord des revenus de la plateforme (ADMIN uniquement)")
    public RevenueSummaryDto adminRevenue() {
        List<PaymentTransaction> paid = txRepository.findByStatusOrderByPaidAtDesc(PaymentStatus.PAID);
        long proRev = 0L;
        long boostRev = 0L;
        long bookingComm = 0L;
        long gross = 0L;

        for (PaymentTransaction tx : paid) {
            gross += tx.getAmountCents();
            switch (tx.getType()) {
                case PRO_SUBSCRIPTION -> proRev += tx.getPlatformFeeCents();
                case BOOST_LISTING -> boostRev += tx.getPlatformFeeCents();
                case SERVICE_BOOKING -> bookingComm += tx.getPlatformFeeCents();
            }
        }

        List<PaymentDto> recent = txRepository.findAllByOrderByCreatedAtDesc()
                .stream()
                .limit(20)
                .map(PaymentDto::from)
                .toList();

        return new RevenueSummaryDto(
                proRev + boostRev + bookingComm,
                proRev,
                boostRev,
                bookingComm,
                gross,
                paid.size(),
                recent
        );
    }
}
