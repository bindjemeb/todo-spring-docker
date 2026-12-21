package com.bindj.services.repositories;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.enums.ServiceStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ServiceListingRepository extends JpaRepository<ServiceListing, Long> {
    List<ServiceListing> findAllByOrderByCreatedAtDesc();
    List<ServiceListing> findByPublisherOrderByCreatedAtDesc(AppUser publisher);
    List<ServiceListing> findByClientOrderByCreatedAtDesc(AppUser client);
    Optional<ServiceListing> findByIdAndPublisher(Long id, AppUser publisher);
    boolean existsByTitleIgnoreCase(String title);
    long countByPublisherAndStatusIn(AppUser publisher, Collection<ServiceStatus> statuses);
}
