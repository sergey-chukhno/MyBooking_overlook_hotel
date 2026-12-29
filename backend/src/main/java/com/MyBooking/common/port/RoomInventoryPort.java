package com.MyBooking.common.port;

import com.MyBooking.room.domain.Room;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Cross-module port owned by the {@code room} bounded context.
 * Provides room lookup, pessimistic locking, and availability queries to consumer modules.
 */
public interface RoomInventoryPort {

    Optional<Room> findById(Long id);

    Optional<Room> findByIdForUpdate(Long id);

    List<Room> findAllByIdsForUpdateOrdered(Collection<Long> ids);

    Optional<Room> findByPublicId(UUID publicId);

    List<Room> findAvailableRooms(LocalDate checkIn, LocalDate checkOut, Integer numberOfGuests);

    boolean isVirtualSuiteAvailable(UUID virtualSuitePublicId, LocalDate checkIn, LocalDate checkOut);
}
