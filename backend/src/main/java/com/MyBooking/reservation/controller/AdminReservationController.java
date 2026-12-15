package com.MyBooking.reservation.controller;

import com.MyBooking.reservation.domain.ReservationStatus;
import com.MyBooking.reservation.dto.ReservationResponseDto;
import com.MyBooking.reservation.dto.ReservationUpdateRequestDto;
import com.MyBooking.reservation.service.ReservationService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.UUID;

/**
 * IDP-T08 (ADR-0021):
 * Controller for admin-specific reservation management using RFC 9562 UUIDv7 identifiers.
 */
@RestController
@RequestMapping("/api/admin/reservations")
public class AdminReservationController {

    @Autowired
    private ReservationService reservationService;

    @GetMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewReservations(authentication)")
    public ResponseEntity<Page<ReservationResponseDto>> getAllReservations(
            @RequestParam(required = false) UUID clientPublicId,
            @RequestParam(required = false) UUID roomPublicId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String checkInFrom,
            @RequestParam(required = false) String checkInTo,
            @RequestParam(required = false) String checkOutFrom,
            @RequestParam(required = false) String checkOutTo,
            Pageable pageable) {
        boolean hasFilters = clientPublicId != null || roomPublicId != null || status != null ||
                           checkInFrom != null || checkInTo != null ||
                           checkOutFrom != null || checkOutTo != null;

        Page<ReservationResponseDto> reservations;
        if (hasFilters) {
            ReservationStatus parsedStatus = status != null ? ReservationStatus.valueOf(status) : null;
            LocalDate parsedCheckInFrom = checkInFrom != null ? LocalDate.parse(checkInFrom) : null;
            LocalDate parsedCheckInTo = checkInTo != null ? LocalDate.parse(checkInTo) : null;
            LocalDate parsedCheckOutFrom = checkOutFrom != null ? LocalDate.parse(checkOutFrom) : null;
            LocalDate parsedCheckOutTo = checkOutTo != null ? LocalDate.parse(checkOutTo) : null;

            reservations = reservationService.searchReservationsByPublicCriteria(
                clientPublicId,
                roomPublicId,
                parsedStatus,
                parsedCheckInFrom,
                parsedCheckInTo,
                parsedCheckOutFrom,
                parsedCheckOutTo,
                null,
                pageable
            );
        } else {
            reservations = reservationService.getAllReservationsAsDto(pageable);
        }

        return ResponseEntity.ok(reservations);
    }

    @GetMapping("/{reservationPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewReservations(authentication)")
    public ResponseEntity<ReservationResponseDto> getReservation(@PathVariable UUID reservationPublicId) {
        ReservationResponseDto reservation = reservationService.getReservationByPublicIdAsDto(reservationPublicId);
        return ResponseEntity.ok(reservation);
    }

    @PutMapping("/{reservationPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageReservations(authentication)")
    public ResponseEntity<ReservationResponseDto> updateReservation(
            @PathVariable UUID reservationPublicId,
            @Valid @RequestBody ReservationUpdateRequestDto request) {
        ReservationResponseDto updatedReservation = reservationService.updateReservationByPublicId(
            reservationPublicId, request);
        return ResponseEntity.ok(updatedReservation);
    }

    @DeleteMapping("/{reservationPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageReservations(authentication)")
    public ResponseEntity<Void> cancelReservation(@PathVariable UUID reservationPublicId) {
        reservationService.cancelReservationByPublicId(reservationPublicId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{reservationPublicId}/reassign")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageReservations(authentication)")
    public ResponseEntity<ReservationResponseDto> reassignReservation(
            @PathVariable UUID reservationPublicId,
            @RequestParam UUID newRoomPublicId) {
        ReservationResponseDto updatedReservation = reservationService.reassignReservationByPublicId(
            reservationPublicId, newRoomPublicId);
        return ResponseEntity.ok(updatedReservation);
    }

    @GetMapping("/client/{clientPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewReservations(authentication)")
    public ResponseEntity<Page<ReservationResponseDto>> getReservationsByClient(
            @PathVariable UUID clientPublicId,
            Pageable pageable) {
        Page<ReservationResponseDto> reservations = reservationService.getReservationsByClientPublicId(clientPublicId, pageable);
        return ResponseEntity.ok(reservations);
    }

    @GetMapping("/room/{roomPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewReservations(authentication)")
    public ResponseEntity<Page<ReservationResponseDto>> getReservationsByRoom(
            @PathVariable UUID roomPublicId,
            Pageable pageable) {
        Page<ReservationResponseDto> reservations = reservationService.getReservationsByRoomPublicId(roomPublicId, pageable);
        return ResponseEntity.ok(reservations);
    }
}
