package com.bindj.services.repositories;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.PaymentTransaction;
import com.bindj.services.enums.PaymentStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PaymentTransactionRepository extends JpaRepository<PaymentTransaction, Long> {

    Optional<PaymentTransaction> findByStripeSessionId(String stripeSessionId);

    List<PaymentTransaction> findByUserOrderByCreatedAtDesc(AppUser user);

    List<PaymentTransaction> findAllByOrderByCreatedAtDesc();

    List<PaymentTransaction> findByStatusOrderByPaidAtDesc(PaymentStatus status);

    void deleteByServiceListingId(Long serviceId);

    void deleteByUser(AppUser user);
}
