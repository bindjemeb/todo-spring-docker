package com.bindj.services.repositories;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.ServiceReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ServiceReviewRepository extends JpaRepository<ServiceReview, Long> {

    Optional<ServiceReview> findByServiceListingId(Long serviceId);

    boolean existsByServiceListingId(Long serviceId);

    List<ServiceReview> findByProviderIdOrderByCreatedAtDesc(Long providerId);

    @Query("select avg(r.rating) from ServiceReview r where r.provider.id = :providerId")
    Double findAverageRatingByProviderId(@Param("providerId") Long providerId);

    long countByProviderId(Long providerId);

    void deleteByServiceListingId(Long serviceId);

    void deleteByAuthorOrProvider(AppUser author, AppUser provider);
}
