package com.MyBooking.room.repository;

import com.MyBooking.room.domain.RoomAttributeAssignment;
import com.MyBooking.room.domain.RoomAttributeAssignmentId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface RoomAttributeAssignmentRepository
        extends JpaRepository<RoomAttributeAssignment, RoomAttributeAssignmentId> {

    List<RoomAttributeAssignment> findByIdRoomId(Long roomId);

    List<RoomAttributeAssignment> findByIdRoomIdIn(Collection<Long> roomIds);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM RoomAttributeAssignment a WHERE a.id.roomId = :roomId")
    void deleteByRoomId(@Param("roomId") Long roomId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM RoomAttributeAssignment a WHERE a.id.attributeId = :attributeId")
    void deleteByAttributeId(@Param("attributeId") Long attributeId);

    /**
     * Strict AND filter: returns room IDs that hold EVERY requested active attribute code.
     */
    @Query("SELECT a.id.roomId FROM RoomAttributeAssignment a " +
           "JOIN RoomAttribute attr ON attr.id = a.id.attributeId " +
           "WHERE attr.active = true AND UPPER(attr.code) IN :codes " +
           "GROUP BY a.id.roomId " +
           "HAVING COUNT(DISTINCT UPPER(attr.code)) = :codeCount")
    List<Long> findRoomIdsMatchingAllActiveAttributeCodes(
            @Param("codes") Collection<String> codes,
            @Param("codeCount") long codeCount
    );
}
