package com.MyBooking.room.repository;

import com.MyBooking.room.domain.RoomAttribute;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RoomAttributeRepository extends JpaRepository<RoomAttribute, Long> {

    Optional<RoomAttribute> findByPublicId(UUID publicId);

    Optional<RoomAttribute> findByCodeIgnoreCase(String code);

    boolean existsByCodeIgnoreCase(String code);

    List<RoomAttribute> findByActiveTrueOrderByCategoryAscNameAsc();

    List<RoomAttribute> findAllByOrderByCategoryAscNameAsc();

    @Query("SELECT a FROM RoomAttribute a WHERE UPPER(a.code) IN :codes")
    List<RoomAttribute> findByUpperCodeIn(@Param("codes") Collection<String> codes);
}
