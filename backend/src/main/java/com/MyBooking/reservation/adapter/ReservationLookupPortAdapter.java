package com.MyBooking.reservation.adapter;

import com.MyBooking.common.port.ReservationLookupPort;
import com.MyBooking.reservation.domain.Reservation;
import com.MyBooking.reservation.domain.ReservationStatus;
import com.MyBooking.reservation.repository.ReservationRepository;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

@Component
public class ReservationLookupPortAdapter implements ReservationLookupPort {

    private final ReservationRepository reservationRepository;

    public ReservationLookupPortAdapter(ReservationRepository reservationRepository) {
        this.reservationRepository = reservationRepository;
    }

    @Override
    public Optional<Reservation> findById(Long id) {
        return reservationRepository.findById(id);
    }

    @Override
    public Optional<Reservation> findByPublicId(UUID publicId) {
        return reservationRepository.findByPublicId(publicId);
    }

    @Override
    public Optional<Reservation> findByPublicIdAndClientId(UUID publicId, Long clientId) {
        return reservationRepository.findByPublicIdAndClientId(publicId, clientId);
    }

    @Override
    public boolean hasActiveConfirmedReservation(Long roomId, LocalDate asOfDate) {
        return reservationRepository.existsByRoomIdAndStatusAndCheckOutGreaterThanEqual(
                roomId, ReservationStatus.CONFIRMED, asOfDate);
    }

    @Override
    public boolean hasActiveConfirmedReservationExceedingCapacity(Long roomId, LocalDate asOfDate, int maxCapacity) {
        return reservationRepository.findByRoomId(roomId).stream()
                .anyMatch(r -> r.getStatus() == ReservationStatus.CONFIRMED
                        && r.getCheckOut() != null && !r.getCheckOut().isBefore(asOfDate)
                        && r.getNumberOfGuests() != null && r.getNumberOfGuests() > maxCapacity);
    }

    @Override
    public boolean hasConflictingReservations(Long roomId, LocalDate checkIn, LocalDate checkOut) {
        return reservationRepository.countConflictingReservations(roomId, checkIn, checkOut) > 0;
    }

    @Override
    public java.util.Set<Long> findConflictingRoomIds(
            java.util.Collection<Long> roomIds,
            LocalDate checkIn,
            LocalDate checkOut
    ) {
        if (roomIds == null || roomIds.isEmpty()) {
            return java.util.Set.of();
        }
        return reservationRepository.findConflictingRoomIds(roomIds, checkIn, checkOut);
    }
}
