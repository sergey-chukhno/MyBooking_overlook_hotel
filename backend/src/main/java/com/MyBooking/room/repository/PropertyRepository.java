package com.MyBooking.room.repository;

import com.MyBooking.room.domain.Property;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Repository
public interface PropertyRepository extends JpaRepository<Property, Long> {

    Optional<Property> findByPublicId(UUID publicId);

    Optional<Property> findByCodeIgnoreCase(String code);

    boolean existsByCodeIgnoreCase(String code);

    List<Property> findByActiveTrueOrderByIdAsc();

    List<Property> findByIdInAndActiveTrueOrderByIdAsc(Collection<Long> ids);

    @Query("SELECT p.id FROM Property p WHERE p.active = true")
    Set<Long> findAllActivePropertyIds();
}
