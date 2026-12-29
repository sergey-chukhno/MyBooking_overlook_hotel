package com.MyBooking.common.port;

import com.MyBooking.reservation.domain.Reservation;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/**
 * Cross-module port owned by the {@code reservation} bounded context.
 * Provides reservation lookup and room-occupancy invariant checks without exposing {@code ReservationRepository}.
 */
public interface ReservationLookupPort {

    Optional<Reservation> findById(Long id);

    Optional<Reservation> findByPublicId(UUID publicId);

    Optional<Reservation> findByPublicIdAndClientId(UUID publicId, Long clientId);

    boolean hasActiveConfirmedReservation(Long roomId, LocalDate asOfDate);

    boolean hasActiveConfirmedReservationExceedingCapacity(Long roomId, LocalDate asOfDate, int maxCapacity);

    boolean hasConflictingReservations(Long roomId, LocalDate checkIn, LocalDate checkOut);

    java.util.Set<Long> findConflictingRoomIds(java.util.Collection<Long> roomIds, LocalDate checkIn, LocalDate checkOut);
}
