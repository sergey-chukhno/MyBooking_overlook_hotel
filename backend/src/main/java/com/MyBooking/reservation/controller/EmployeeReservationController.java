package com.MyBooking.reservation.controller;

import com.MyBooking.reservation.domain.ReservationStatus;
import com.MyBooking.reservation.dto.ReservationResponseDto;
import com.MyBooking.reservation.service.ReservationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.UUID;

/**
 * IDP-T08 (ADR-0021 / T-08):
 * Controller for employee-specific read-only reservation operations using RFC 9562
 * UUIDv7 identifiers, active-employee checks, and single-property tenancy scope.
 */
@RestController
@RequestMapping("/api/employee/reservations")
public class EmployeeReservationController {

    @Autowired
    private ReservationService reservationService;

    @GetMapping("/search")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'FRONT_DESK', 'PROPERTY_MANAGER') and @hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
    public ResponseEntity<Page<ReservationResponseDto>> searchReservations(
            @RequestParam(required = false) UUID clientPublicId,
            @RequestParam(required = false) UUID roomPublicId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String checkInFrom,
            @RequestParam(required = false) String checkInTo,
            @RequestParam(required = false) String checkOutFrom,
            @RequestParam(required = false) String checkOutTo,
            Pageable pageable) {
        ReservationStatus parsedStatus = status != null ? ReservationStatus.valueOf(status) : null;
        LocalDate parsedCheckInFrom = checkInFrom != null ? LocalDate.parse(checkInFrom) : null;
        LocalDate parsedCheckInTo = checkInTo != null ? LocalDate.parse(checkInTo) : null;
        LocalDate parsedCheckOutFrom = checkOutFrom != null ? LocalDate.parse(checkOutFrom) : null;
        LocalDate parsedCheckOutTo = checkOutTo != null ? LocalDate.parse(checkOutTo) : null;

        Page<ReservationResponseDto> reservations = reservationService.searchReservationsByPublicCriteria(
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
        return ResponseEntity.ok(reservations);
    }

    @GetMapping("/{reservationPublicId}")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'FRONT_DESK', 'PROPERTY_MANAGER') and @hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
    public ResponseEntity<ReservationResponseDto> getReservation(@PathVariable UUID reservationPublicId) {
        ReservationResponseDto reservation = reservationService.getReservationByPublicIdAsDto(reservationPublicId);
        return ResponseEntity.ok(reservation);
    }

    @GetMapping("/client/{clientPublicId}")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'FRONT_DESK', 'PROPERTY_MANAGER') and @hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
    public ResponseEntity<Page<ReservationResponseDto>> getReservationsByClient(
            @PathVariable UUID clientPublicId,
            Pageable pageable) {
        Page<ReservationResponseDto> reservations = reservationService.getReservationsByClientPublicId(clientPublicId, pageable);
        return ResponseEntity.ok(reservations);
    }

    @GetMapping("/room/{roomPublicId}")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'FRONT_DESK', 'PROPERTY_MANAGER') and @hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
    public ResponseEntity<Page<ReservationResponseDto>> getReservationsByRoom(
            @PathVariable UUID roomPublicId,
            Pageable pageable) {
        Page<ReservationResponseDto> reservations = reservationService.getReservationsByRoomPublicId(roomPublicId, pageable);
        return ResponseEntity.ok(reservations);
    }

    @GetMapping("/status/{status}")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'FRONT_DESK', 'PROPERTY_MANAGER') and @hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
    public ResponseEntity<Page<ReservationResponseDto>> getReservationsByStatus(
            @PathVariable String status,
            Pageable pageable) {
        ReservationStatus reservationStatus = ReservationStatus.valueOf(status);
        Page<ReservationResponseDto> reservations = reservationService.getReservationsByStatus(reservationStatus, pageable);
        return ResponseEntity.ok(reservations);
    }

    @GetMapping("/date-range")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'FRONT_DESK', 'PROPERTY_MANAGER') and @hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
    public ResponseEntity<Page<ReservationResponseDto>> getReservationsByDateRange(
            @RequestParam String startDate,
            @RequestParam String endDate,
            Pageable pageable) {
        LocalDate start = LocalDate.parse(startDate);
        LocalDate end = LocalDate.parse(endDate);
        Page<ReservationResponseDto> reservations = reservationService.getReservationsByDateRange(start, end, pageable);
        return ResponseEntity.ok(reservations);
    }
}
