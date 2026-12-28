package com.MyBooking.room.controller;

import com.MyBooking.auth.domain.User;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.common.security.TenantContextResolver;
import com.MyBooking.common.security.UserPrincipal;
import com.MyBooking.room.domain.Property;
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
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * IDP-T08 / P4-W4-T01 (ADR-0021 / OWASP API3:2023 / Discrepancy D-05):
 * REST Controller for multi-property room catalog, hierarchy filtering, availability,
 * admin CRUD, and employee status ops with strict per-property BOLA enforcement.
 * Uses narrow DTOs exclusively (zero raw {@code Room} entity serialization or deserialization)
 * and RFC 9562 UUIDv7 {@code publicId} external identifiers.
 */
@RestController
@RequestMapping("/api/rooms")
public class RoomController {

    @Autowired
    private RoomService roomService;

    @Autowired
    private HotelSecurityEvaluator hotelSecurity;

    @Autowired
    private TenantContextResolver tenantContextResolver;

    // ========== CLIENT & ADMIN ENDPOINTS ==========

    @GetMapping
    @PreAuthorize("permitAll()")
    public ResponseEntity<Page<RoomResponseDto>> getRooms(
            @RequestParam(required = false) UUID propertyPublicId,
            @RequestParam(required = false) String building,
            @RequestParam(required = false) String wing,
            @RequestParam(required = false) Integer floor,
            @RequestParam(required = false) RoomType roomType,
            @RequestParam(required = false) Integer minCapacity,
            @RequestParam(required = false) BigDecimal maxPrice,
            @RequestParam(required = false) RoomStatus status,
            @RequestParam(required = false) LocalDate checkIn,
            @RequestParam(required = false) LocalDate checkOut,
            Pageable pageable) {
        if ((checkIn == null) != (checkOut == null)) {
            throw new BusinessRuleException("Both checkIn and checkOut dates must be provided together");
        }

        Long propertyId = propertyPublicId != null
            ? roomService.resolvePropertyIdByPublicId(propertyPublicId)
            : null;

        Page<Room> rooms;
        if (checkIn != null && checkOut != null) {
            rooms = roomService.getAvailableRoomsForDateRangeWithHierarchy(
                checkIn, checkOut, propertyId, building, wing, floor,
                roomType, minCapacity, maxPrice, pageable
            );
        } else {
            rooms = roomService.getRoomsByHierarchyCriteria(
                propertyId, building, wing, floor, roomType, minCapacity, maxPrice, status, pageable
            );
        }

        return ResponseEntity.ok(mapPageToDto(rooms));
    }

    @GetMapping("/{roomPublicId}")
    @PreAuthorize("permitAll()")
    public ResponseEntity<RoomResponseDto> getRoomByPublicId(@PathVariable UUID roomPublicId) {
        Room room = roomService.getRoomByPublicId(roomPublicId);
        return ResponseEntity.ok(mapRoomToDto(room));
    }

    @GetMapping("/{roomPublicId}/availability")
    @PreAuthorize("permitAll()")
    public ResponseEntity<AvailabilityResponse> getRoomAvailability(
            @PathVariable UUID roomPublicId,
            @RequestParam(required = false) LocalDate checkIn,
            @RequestParam(required = false) LocalDate checkOut) {
        if ((checkIn == null) != (checkOut == null)) {
            throw new BusinessRuleException("Both checkIn and checkOut dates must be provided together");
        }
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
    public ResponseEntity<RoomResponseDto> createRoom(
            @Valid @RequestBody RoomCreateRequestDto roomRequest,
            Authentication authentication,
            @AuthenticationPrincipal UserPrincipal principal) {
        Long targetPropertyId;
        if (roomRequest.getPropertyPublicId() != null) {
            targetPropertyId = roomService.resolvePropertyIdByPublicId(roomRequest.getPropertyPublicId());
        } else if (principal != null && principal.getAssignedPropertyIds() != null
                && principal.getAssignedPropertyIds().size() == 1) {
            targetPropertyId = principal.getAssignedPropertyIds().iterator().next();
        } else if (!hotelSecurity.isSuperAdmin(authentication)
                && principal != null && principal.getAssignedPropertyIds() != null
                && principal.getAssignedPropertyIds().size() > 1) {
            throw new BusinessRuleException("propertyPublicId is required when managing multiple properties");
        } else {
            targetPropertyId = tenantContextResolver.getDefaultPropertyId();
        }

        requirePropertyAccess(authentication, targetPropertyId);

        Room createdRoom = roomService.createRoom(
            targetPropertyId,
            roomRequest.getNumber(),
            roomRequest.getRoomType(),
            roomRequest.getPrice(),
            roomRequest.getCurrency(),
            roomRequest.getCapacity(),
            roomRequest.getDescription(),
            roomRequest.getBuilding(),
            roomRequest.getWing(),
            roomRequest.getFloor(),
            roomRequest.getAreaSqm(),
            roomRequest.getBedConfiguration()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(mapRoomToDto(createdRoom));
    }

    @PutMapping("/{roomPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageRoomCatalog(authentication)")
    public ResponseEntity<RoomResponseDto> updateRoom(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomUpdateRequestDto request,
            Authentication authentication) {
        Room existing = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, existing.getPropertyId());

        Room updatedRoom = roomService.updateRoomWithPatch(
            existing.getId(),
            request.getNumber(),
            request.getRoomType(),
            request.getPrice(),
            request.getCurrency(),
            request.getCapacity(),
            request.getDescription(),
            request.getStatus(),
            request.isBuildingProvided(),
            request.getBuilding(),
            request.isWingProvided(),
            request.getWing(),
            request.isFloorProvided(),
            request.getFloor(),
            request.isAreaSqmProvided(),
            request.getAreaSqm(),
            request.isBedConfigurationProvided(),
            request.getBedConfiguration()
        );
        return ResponseEntity.ok(mapRoomToDto(updatedRoom));
    }

    @DeleteMapping("/{roomPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageRoomCatalog(authentication)")
    public ResponseEntity<Void> deleteRoom(
            @PathVariable UUID roomPublicId,
            Authentication authentication) {
        Room existing = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, existing.getPropertyId());

        roomService.deleteRoom(existing.getId());
        return ResponseEntity.noContent().build();
    }

    // ========== EMPLOYEE ENDPOINTS ==========

    @GetMapping("/employee/search")
    @PreAuthorize("(hasAnyRole('ADMIN', 'SUPER_ADMIN', 'AUDITOR') or " +
                  "(hasAnyRole('EMPLOYEE', 'HOUSEKEEPING', 'MAINTENANCE', 'FRONT_DESK', 'PROPERTY_MANAGER', 'REVENUE_MANAGER') " +
                  "and @hotelSecurity.isActiveEmployee(authentication))) " +
                  "and @hotelSecurity.hasPropertyAccess(authentication, null)")
    public ResponseEntity<Page<RoomResponseDto>> searchRooms(
            @RequestParam(required = false) UUID propertyPublicId,
            @RequestParam(required = false) String building,
            @RequestParam(required = false) String wing,
            @RequestParam(required = false) Integer floor,
            @RequestParam(required = false) String number,
            @RequestParam(required = false) RoomStatus status,
            @RequestParam(required = false) RoomType roomType,
            Pageable pageable,
            Authentication authentication,
            @AuthenticationPrincipal UserPrincipal principal) {
        Set<Long> scopedPropertyIds;
        if (propertyPublicId != null) {
            Long targetPropertyId = roomService.resolvePropertyIdByPublicId(propertyPublicId);
            requirePropertyAccess(authentication, targetPropertyId);
            scopedPropertyIds = Set.of(targetPropertyId);
        } else {
            scopedPropertyIds = principal != null ? principal.getAssignedPropertyIds() : Set.of();
        }

        Page<Room> rooms = roomService.searchRoomsForProperties(
            scopedPropertyIds, number, building, wing, floor, status, roomType, pageable
        );
        return ResponseEntity.ok(mapPageToDto(rooms));
    }

    @PutMapping("/employee/{roomPublicId}/status")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'HOUSEKEEPING', 'MAINTENANCE', 'FRONT_DESK', 'PROPERTY_MANAGER') " +
                  "and (@hotelSecurity.canManageHousekeeping(authentication) or @hotelSecurity.canManageMaintenance(authentication)) " +
                  "and @hotelSecurity.hasPropertyAccess(authentication, null)")
    public ResponseEntity<RoomResponseDto> updateRoomStatus(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomStatusUpdateRequest request,
            Authentication authentication,
            @AuthenticationPrincipal UserPrincipal principal) {
        Room existing = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, existing.getPropertyId());

        User user = roomService.getUserByUsername(principal.getEmail());
        Room updatedRoom = roomService.updateRoomStatus(
            existing.getId(),
            request.getNewStatus(),
            user
        );

        return ResponseEntity.ok(mapRoomToDto(updatedRoom));
    }

    // ========== PRIVATE HELPERS ==========

    private void requirePropertyAccess(Authentication authentication, Long propertyId) {
        if (!hotelSecurity.hasPropertyAccess(authentication, propertyId)) {
            throw new AccessDeniedException("You do not have access to this property");
        }
    }

    private RoomResponseDto mapRoomToDto(Room room) {
        Map<Long, Property> properties = roomService.resolvePropertiesByIds(Set.of(room.getPropertyId()));
        return RoomResponseDto.from(room, properties.get(room.getPropertyId()));
    }

    private Page<RoomResponseDto> mapPageToDto(Page<Room> rooms) {
        Set<Long> propertyIds = rooms.getContent().stream()
            .map(Room::getPropertyId)
            .collect(Collectors.toSet());
        Map<Long, Property> properties = roomService.resolvePropertiesByIds(propertyIds);
        return rooms.map(room -> RoomResponseDto.from(room, properties.get(room.getPropertyId())));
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
