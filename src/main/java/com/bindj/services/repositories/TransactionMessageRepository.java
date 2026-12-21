package com.bindj.services.repositories;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.TransactionMessage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TransactionMessageRepository extends JpaRepository<TransactionMessage, Long> {

    List<TransactionMessage> findByServiceListingIdAndClientIdOrderByCreatedAtAsc(Long serviceId, Long clientId);

    List<TransactionMessage> findBySenderOrRecipientOrderByCreatedAtDesc(AppUser sender, AppUser recipient);

    long countByRecipientAndReadByRecipientFalse(AppUser recipient);

    void deleteByServiceListingId(Long serviceId);

    void deleteBySenderOrRecipientOrClient(AppUser sender, AppUser recipient, AppUser client);
}
