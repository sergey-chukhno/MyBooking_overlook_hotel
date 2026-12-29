package com.MyBooking.room.repository;

import com.MyBooking.room.domain.VirtualSuite;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface VirtualSuiteRepository extends JpaRepository<VirtualSuite, Long> {

    Optional<VirtualSuite> findByPublicId(UUID publicId);

    List<VirtualSuite> findByPropertyIdOrderByCodeAsc(Long propertyId);

    List<VirtualSuite> findByPropertyIdAndActiveTrueOrderByCodeAsc(Long propertyId);

    List<VirtualSuite> findByActiveTrueOrderByPropertyIdAscCodeAsc();

    List<VirtualSuite> findAllByOrderByPropertyIdAscCodeAsc();

    boolean existsByPropertyIdAndCodeIgnoreCase(Long propertyId, String code);
}
