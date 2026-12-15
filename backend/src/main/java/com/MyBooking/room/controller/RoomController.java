package com.MyBooking.room.controller;

import com.MyBooking.auth.domain.User;
import com.MyBooking.common.security.UserPrincipal;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.RoomType;
import com.MyBooking.room.dto.RoomCreateRequestDto;
import com.MyBooking.room.dto.RoomResponseDto;
import com.MyBooking.room.dto.RoomUpdateRequestDto;
import com.MyBooking.room.service.RoomService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * IDP-T08 (ADR-0021 / OWASP API3:2023 / Discrepancy D-05):
 * REST Controller for room catalog, availability, admin CRUD, and employee status ops.
 * Uses narrow DTOs exclusively (zero raw {@code Room} entity serialization or deserialization)
 * and RFC 9562 UUIDv7 {@code publicId} external identifiers.
 */
@RestController
@RequestMapping("/api/rooms")
public class RoomController {

    @Autowired
    private RoomService roomService;

    // ========== CLIENT & ADMIN ENDPOINTS ==========

    @GetMapping
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Page<RoomResponseDto>> getRooms(
            @RequestParam(required = false) RoomType roomType,
            @RequestParam(required = false) Integer minCapacity,
            @RequestParam(required = false) BigDecimal maxPrice,
            @RequestParam(required = false) RoomStatus status,
            @RequestParam(required = false) LocalDate checkIn,
            @RequestParam(required = false) LocalDate checkOut,
            Pageable pageable) {
        Page<Room> rooms;

        if (checkIn != null && checkOut != null) {
            if (roomType != null || minCapacity != null) {
                rooms = roomService.getAvailableRoomsForDateRangeWithFilters(
                    checkIn, checkOut, roomType, minCapacity, pageable);
            } else {
                rooms = roomService.getAvailableRoomsForDateRange(checkIn, checkOut, pageable);
            }
        } else {
            rooms = roomService.getRoomsByCriteria(roomType, minCapacity, maxPrice, status, pageable);
        }

        return ResponseEntity.ok(rooms.map(RoomResponseDto::from));
    }

    @GetMapping("/{roomPublicId}")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<RoomResponseDto> getRoomByPublicId(@PathVariable UUID roomPublicId) {
        Room room = roomService.getRoomByPublicId(roomPublicId);
        return ResponseEntity.ok(RoomResponseDto.from(room));
    }

    @GetMapping("/{roomPublicId}/availability")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<AvailabilityResponse> getRoomAvailability(
            @PathVariable UUID roomPublicId,
            @RequestParam(required = false) LocalDate checkIn,
            @RequestParam(required = false) LocalDate checkOut) {
        if (checkIn != null && checkOut != null) {
            boolean isAvailable = roomService.isRoomAvailableByPublicId(roomPublicId, checkIn, checkOut);
            return ResponseEntity.ok(new AvailabilityResponse(roomPublicId, isAvailable, checkIn, checkOut));
        } else {
            String status = roomService.getRoomAvailabilityStatusByPublicId(roomPublicId);
            return ResponseEntity.ok(new AvailabilityResponse(roomPublicId, status));
        }
    }

    // ========== ADMIN ENDPOINTS ==========

    @PostMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageRoomCatalog(authentication)")
    public ResponseEntity<RoomResponseDto> createRoom(@Valid @RequestBody RoomCreateRequestDto roomRequest) {
        Room createdRoom = roomService.createRoom(
            roomRequest.getNumber(),
            roomRequest.getRoomType(),
            roomRequest.getPrice(),
            roomRequest.getCurrency(),
            roomRequest.getCapacity(),
            roomRequest.getDescription()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(RoomResponseDto.from(createdRoom));
    }

    @PutMapping("/{roomPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageRoomCatalog(authentication)")
    public ResponseEntity<RoomResponseDto> updateRoom(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomUpdateRequestDto request) {
        Room updatedRoom = roomService.updateRoomByPublicId(
            roomPublicId,
            request.getNumber(),
            request.getRoomType(),
            request.getPrice(),
            request.getCurrency(),
            request.getCapacity(),
            request.getDescription(),
            request.getStatus()
        );
        return ResponseEntity.ok(RoomResponseDto.from(updatedRoom));
    }

    @DeleteMapping("/{roomPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageRoomCatalog(authentication)")
    public ResponseEntity<Void> deleteRoom(@PathVariable UUID roomPublicId) {
        roomService.deleteRoomByPublicId(roomPublicId);
        return ResponseEntity.noContent().build();
    }

    // ========== EMPLOYEE ENDPOINTS ==========

    @GetMapping("/employee/search")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'HOUSEKEEPING', 'MAINTENANCE', 'FRONT_DESK', 'PROPERTY_MANAGER') and (@hotelSecurity.canManageHousekeeping(authentication) or @hotelSecurity.canManageMaintenance(authentication)) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
    public ResponseEntity<Page<RoomResponseDto>> searchRooms(
            @RequestParam(required = false) String number,
            @RequestParam(required = false) RoomStatus status,
            @RequestParam(required = false) RoomType roomType,
            Pageable pageable) {
        Page<Room> rooms;

        if (number != null && !number.trim().isEmpty()) {
            Room room = roomService.getRoomByNumber(number);
            rooms = new PageImpl<>(List.of(room), pageable, 1);
        } else if (status != null) {
            rooms = roomService.getRoomsByStatus(status, pageable);
        } else if (roomType != null) {
            rooms = roomService.getRoomsByType(roomType, pageable);
        } else {
            rooms = roomService.getAllRooms(pageable);
        }

        return ResponseEntity.ok(rooms.map(RoomResponseDto::from));
    }

    @PutMapping("/employee/{roomPublicId}/status")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'HOUSEKEEPING', 'MAINTENANCE', 'FRONT_DESK', 'PROPERTY_MANAGER') and (@hotelSecurity.canManageHousekeeping(authentication) or @hotelSecurity.canManageMaintenance(authentication)) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
    public ResponseEntity<RoomResponseDto> updateRoomStatus(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomStatusUpdateRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {
        User user = roomService.getUserByUsername(principal.getEmail());

        Room updatedRoom = roomService.updateRoomStatusByPublicId(
            roomPublicId,
            request.getNewStatus(),
            user
        );

        return ResponseEntity.ok(RoomResponseDto.from(updatedRoom));
    }

    // ========== INNER CLASSES ==========

    public static class AvailabilityResponse {
        private UUID roomPublicId;
        private boolean available;
        private String status;
        private LocalDate checkIn;
        private LocalDate checkOut;

        public AvailabilityResponse(UUID roomPublicId, boolean available, LocalDate checkIn, LocalDate checkOut) {
            this.roomPublicId = roomPublicId;
            this.available = available;
            this.checkIn = checkIn;
            this.checkOut = checkOut;
        }

        public AvailabilityResponse(UUID roomPublicId, String status) {
            this.roomPublicId = roomPublicId;
            this.status = status;
        }

        public UUID getRoomPublicId() { return roomPublicId; }
        public void setRoomPublicId(UUID roomPublicId) { this.roomPublicId = roomPublicId; }
        public boolean isAvailable() { return available; }
        public void setAvailable(boolean available) { this.available = available; }
        public String getStatus() { return status; }
        public void setStatus(String status) { this.status = status; }
        public LocalDate getCheckIn() { return checkIn; }
        public void setCheckIn(LocalDate checkIn) { this.checkIn = checkIn; }
        public LocalDate getCheckOut() { return checkOut; }
        public void setCheckOut(LocalDate checkOut) { this.checkOut = checkOut; }
    }

    public static class RoomStatusUpdateRequest {
        @jakarta.validation.constraints.NotNull(message = "New status is required")
        private RoomStatus newStatus;
        private String notes;
        private String updateReason;

        public RoomStatus getNewStatus() { return newStatus; }
        public void setNewStatus(RoomStatus newStatus) { this.newStatus = newStatus; }
        public String getNotes() { return notes; }
        public void setNotes(String notes) { this.notes = notes; }
        public String getUpdateReason() { return updateReason; }
        public void setUpdateReason(String updateReason) { this.updateReason = updateReason; }
    }
}
