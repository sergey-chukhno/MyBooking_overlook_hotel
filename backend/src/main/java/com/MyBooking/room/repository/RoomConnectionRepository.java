package com.MyBooking.room.repository;

import com.MyBooking.room.domain.RoomConnection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface RoomConnectionRepository extends JpaRepository<RoomConnection, Long> {

    List<RoomConnection> findByPropertyId(Long propertyId);

    @Query("SELECT c FROM RoomConnection c WHERE c.roomAId = :roomId OR c.roomBId = :roomId")
    List<RoomConnection> findByRoomId(@Param("roomId") Long roomId);

    Optional<RoomConnection> findByRoomAIdAndRoomBId(Long roomAId, Long roomBId);

    boolean existsByRoomAIdAndRoomBId(Long roomAId, Long roomBId);
}
