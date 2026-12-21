package com.bindj.services.repositories;

import com.bindj.services.entities.ServicePhoto;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ServicePhotoRepository extends JpaRepository<ServicePhoto, Long> {

    @Query("select p.id from ServicePhoto p where p.serviceListing.id = :serviceId order by p.id asc")
    List<Long> findPhotoIdsByServiceId(@Param("serviceId") Long serviceId);

    List<ServicePhoto> findByServiceListingIdOrderByIdAsc(Long serviceId);

    long countByServiceListingId(Long serviceId);

    Optional<ServicePhoto> findByIdAndServiceListingId(Long id, Long serviceId);

    void deleteByServiceListingId(Long serviceId);
}
