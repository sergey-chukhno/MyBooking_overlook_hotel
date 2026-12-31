package com.MyBooking.room.controller;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.common.security.TenantContextResolver;
import com.MyBooking.common.security.UserPrincipal;
import com.MyBooking.room.domain.OperationalRoomStatus;
import com.MyBooking.room.domain.Property;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomOperationalStateMachine;
import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.RoomStatusUpdate;
import com.MyBooking.room.domain.RoomType;
import com.MyBooking.room.dto.NightAuditRolloverResponseDto;
import com.MyBooking.room.dto.OperationalStatusTransitionRequestDto;
import com.MyBooking.room.dto.RoomAttributeSummaryDto;
import com.MyBooking.room.dto.RoomAttributesReplaceRequestDto;
import com.MyBooking.room.dto.RoomConnectionCreateRequestDto;
import com.MyBooking.room.dto.RoomConnectionDto;
import com.MyBooking.room.dto.RoomCreateRequestDto;
import com.MyBooking.room.dto.RoomPhotoDto;
import com.MyBooking.room.dto.RoomResponseDto;
import com.MyBooking.room.dto.RoomStatusHistoryItemDto;
import com.MyBooking.room.dto.RoomUpdateRequestDto;
import com.MyBooking.room.dto.VirtualSuiteSummaryDto;
import com.MyBooking.room.service.RoomMerchandisingService;
import com.MyBooking.room.service.RoomPhotoService;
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
import java.util.List;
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

    @Autowired(required = false)
    private RoomMerchandisingService roomMerchandisingService;

    @Autowired(required = false)
    private RoomPhotoService roomPhotoService;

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
            @RequestParam(required = false) List<String> attributes,
            Pageable pageable) {
        if ((checkIn == null) != (checkOut == null)) {
            throw new BusinessRuleException("Both checkIn and checkOut dates must be provided together");
        }

        Long propertyId = propertyPublicId != null
            ? roomService.resolvePropertyIdByPublicId(propertyPublicId)
            : null;

        List<Long> allowedRoomIds = (roomMerchandisingService != null && attributes != null && !attributes.isEmpty())
            ? roomMerchandisingService.resolveRoomIdsMatchingAllAttributeCodes(attributes)
            : null;

        Page<Room> rooms;
        if (checkIn != null && checkOut != null) {
            rooms = roomService.getAvailableRoomsForDateRangeWithHierarchy(
                checkIn, checkOut, propertyId, building, wing, floor,
                roomType, minCapacity, maxPrice, allowedRoomIds, pageable
            );
        } else {
            rooms = roomService.getRoomsByHierarchyCriteria(
                propertyId, building, wing, floor, roomType, minCapacity, maxPrice, status, allowedRoomIds, pageable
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
        Role callerRole = extractCallerRole(authentication, principal);
        Map<Long, Property> properties = roomService.resolvePropertiesByIds(Set.of(createdRoom.getPropertyId()));
        RoomResponseDto response = RoomResponseDto.fromOperational(
            createdRoom, properties.get(createdRoom.getPropertyId()), callerRole
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PutMapping("/{roomPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageRoomCatalog(authentication)")
    public ResponseEntity<RoomResponseDto> updateRoom(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomUpdateRequestDto request,
            Authentication authentication,
            @AuthenticationPrincipal UserPrincipal principal) {
        Room existing = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, existing.getPropertyId());

        Role callerRole = extractCallerRole(authentication, principal);
        boolean statusChanged = request.getStatus() != existing.getStatus();
        if (statusChanged && (callerRole == null
                || (!callerRole.isGlobalAdmin() && callerRole != Role.PROPERTY_MANAGER))) {
            throw new AccessDeniedException(
                "Role " + callerRole + " is not authorized to change room status via catalog update"
            );
        }
        User statusActor = (statusChanged && principal != null && principal.getEmail() != null)
            ? roomService.getUserByUsername(principal.getEmail())
            : null;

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
            request.getBedConfiguration(),
            statusActor
        );
        return ResponseEntity.ok(mapOperationalRoomToDto(updatedRoom, authentication, principal));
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
            @RequestParam(required = false) OperationalRoomStatus operationalStatus,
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
            scopedPropertyIds, number, building, wing, floor, status, operationalStatus, roomType, pageable
        );
        return ResponseEntity.ok(mapOperationalPageToDto(rooms, authentication, principal));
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
        if (principal == null || principal.getEmail() == null) {
            throw new AccessDeniedException("Authenticated user principal is required");
        }
        Room existing = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, existing.getPropertyId());

        Role callerRole = extractCallerRole(authentication, principal);
        OperationalRoomStatus currentOp = existing.getOperationalStatus() != null
            ? existing.getOperationalStatus()
            : OperationalRoomStatus.fromCoarseDefault(existing.getStatus());
        OperationalRoomStatus targetOp = roomService.resolveLegacyCoarseTarget(
            currentOp, request.getNewStatus(), callerRole
        );
        String reason = request.getUpdateReason();
        if ((reason == null || reason.isBlank())
                && RoomOperationalStateMachine.requiresReason(currentOp, targetOp, callerRole)) {
            reason = "Legacy coarse status update";
        }

        User user = roomService.getUserByUsername(principal.getEmail());
        Room updatedRoom = roomService.transitionOperationalStatus(
            existing.getId(),
            targetOp,
            callerRole,
            user,
            reason,
            request.getNotes()
        );

        return ResponseEntity.ok(mapOperationalRoomToDto(updatedRoom, authentication, principal));
    }

    @PutMapping("/employee/{roomPublicId}/operational-status")
    @PreAuthorize("@hotelSecurity.isSuperAdmin(authentication) or @hotelSecurity.isActiveEmployee(authentication)")
    public ResponseEntity<RoomResponseDto> transitionOperationalStatus(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody OperationalStatusTransitionRequestDto request,
            Authentication authentication,
            @AuthenticationPrincipal UserPrincipal principal) {
        if (principal == null || principal.getEmail() == null) {
            throw new AccessDeniedException("Authenticated user principal is required");
        }
        Room existing = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, existing.getPropertyId());

        Role callerRole = extractCallerRole(authentication, principal);
        User actor = roomService.getUserByUsername(principal.getEmail());
        Room updatedRoom = roomService.transitionOperationalStatus(
            existing.getId(),
            request.getNewOperationalStatus(),
            callerRole,
            actor,
            request.getReason(),
            request.getNotes()
        );
        return ResponseEntity.ok(mapOperationalRoomToDto(updatedRoom, authentication, principal));
    }

    @GetMapping("/employee/{roomPublicId}/status-history")
    @PreAuthorize("(@hotelSecurity.isReadOnlyAuditor(authentication) or @hotelSecurity.canManageReservations(authentication)) " +
                  "and @hotelSecurity.hasPropertyAccess(authentication, null)")
    public ResponseEntity<Page<RoomStatusHistoryItemDto>> getRoomStatusHistory(
            @PathVariable UUID roomPublicId,
            Pageable pageable,
            Authentication authentication) {
        Room existing = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, existing.getPropertyId());

        Property property = roomService.resolvePropertiesByIds(Set.of(existing.getPropertyId()))
            .get(existing.getPropertyId());
        Page<RoomStatusUpdate> history = roomService.getRoomStatusHistory(
            existing.getId(), existing.getPropertyId(), pageable
        );
        return ResponseEntity.ok(history.map(item -> RoomStatusHistoryItemDto.from(item, property)));
    }

    @PostMapping("/employee/night-audit/stayover-rollover")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<NightAuditRolloverResponseDto> runStayoverRollover(
            @RequestParam(required = false) UUID propertyPublicId,
            @RequestParam(required = false) String reason,
            Authentication authentication,
            @AuthenticationPrincipal UserPrincipal principal) {
        if (principal == null || principal.getEmail() == null) {
            throw new AccessDeniedException("Authenticated user principal is required");
        }
        Long targetPropertyId;
        if (propertyPublicId != null) {
            targetPropertyId = roomService.resolvePropertyIdByPublicId(propertyPublicId);
        } else if (principal.getAssignedPropertyIds() != null
                && principal.getAssignedPropertyIds().size() == 1) {
            targetPropertyId = principal.getAssignedPropertyIds().iterator().next();
        } else if (!hotelSecurity.isSuperAdmin(authentication)
                && principal.getAssignedPropertyIds() != null
                && principal.getAssignedPropertyIds().size() > 1) {
            throw new BusinessRuleException("propertyPublicId is required when managing multiple properties");
        } else {
            targetPropertyId = tenantContextResolver.getDefaultPropertyId();
        }
        requirePropertyAccess(authentication, targetPropertyId);

        String resolvedReason = (reason != null && !reason.isBlank())
            ? reason.trim()
            : "Night Audit daily stayover rollover";
        if (resolvedReason.length() > 160) {
            throw new BusinessRuleException("Reason must not exceed 160 characters");
        }
        User actor = roomService.getUserByUsername(principal.getEmail());
        int transitionedCount = roomService.runStayoverDirtyRolloverForProperty(
            targetPropertyId, resolvedReason, actor, false
        );
        Property property = roomService.resolvePropertiesByIds(Set.of(targetPropertyId)).get(targetPropertyId);
        return ResponseEntity.ok(new NightAuditRolloverResponseDto(
            property != null ? property.getPublicId() : null,
            transitionedCount,
            resolvedReason
        ));
    }

    // ========== P4-W4-T03: ABS ATTRIBUTES, CONNECTIONS & VIRTUAL SUITES ==========

    @GetMapping("/{roomPublicId}/attributes")
    @PreAuthorize("permitAll()")
    public ResponseEntity<List<RoomAttributeSummaryDto>> getRoomAttributes(@PathVariable UUID roomPublicId) {
        return ResponseEntity.ok(roomMerchandisingService.getAttributesForRoom(roomPublicId));
    }

    @PutMapping("/{roomPublicId}/attributes")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<List<RoomAttributeSummaryDto>> replaceRoomAttributes(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomAttributesReplaceRequestDto request,
            Authentication authentication) {
        Room room = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, room.getPropertyId());
        return ResponseEntity.ok(roomMerchandisingService.replaceAttributesForRoom(room, request.getAttributeCodes()));
    }

    @GetMapping("/{roomPublicId}/connections")
    @PreAuthorize("permitAll()")
    public ResponseEntity<List<RoomConnectionDto>> getRoomConnections(@PathVariable UUID roomPublicId) {
        return ResponseEntity.ok(roomMerchandisingService.getConnectionsForRoom(roomPublicId));
    }

    @PostMapping("/{roomPublicId}/connections")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<RoomConnectionDto> createRoomConnection(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomConnectionCreateRequestDto request,
            Authentication authentication) {
        Room source = roomService.getRoomByPublicId(roomPublicId);
        Room target = roomService.getRoomByPublicId(request.getTargetRoomPublicId());
        requirePropertyAccess(authentication, source.getPropertyId());
        requirePropertyAccess(authentication, target.getPropertyId());
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(roomMerchandisingService.createConnection(source, target, request.getConnectionType()));
    }

    @DeleteMapping("/{roomPublicId}/connections/{targetRoomPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<Void> deleteRoomConnection(
            @PathVariable UUID roomPublicId,
            @PathVariable UUID targetRoomPublicId,
            Authentication authentication) {
        Room source = roomService.getRoomByPublicId(roomPublicId);
        Room target = roomService.getRoomByPublicId(targetRoomPublicId);
        requirePropertyAccess(authentication, source.getPropertyId());
        requirePropertyAccess(authentication, target.getPropertyId());
        roomMerchandisingService.deleteConnection(source, target);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{roomPublicId}/virtual-suites")
    @PreAuthorize("permitAll()")
    public ResponseEntity<List<VirtualSuiteSummaryDto>> getRoomVirtualSuites(@PathVariable UUID roomPublicId) {
        return ResponseEntity.ok(roomMerchandisingService.getActiveVirtualSuitesContainingRoom(roomPublicId));
    }

    // ========== PRIVATE HELPERS ==========

    private void requirePropertyAccess(Authentication authentication, Long propertyId) {
        if (!hotelSecurity.hasPropertyAccess(authentication, propertyId)) {
            throw new AccessDeniedException("You do not have access to this property");
        }
    }

    private RoomResponseDto mapRoomToDto(Room room) {
        Map<Long, Property> properties = roomService.resolvePropertiesByIds(Set.of(room.getPropertyId()));
        RoomResponseDto dto = RoomResponseDto.fromPublic(room, properties.get(room.getPropertyId()));
        enrichAttributesAndPhotos(List.of(room), Map.of(room.getId(), dto));
        return dto;
    }

    private Page<RoomResponseDto> mapPageToDto(Page<Room> rooms) {
        Set<Long> propertyIds = rooms.getContent().stream()
            .map(Room::getPropertyId)
            .collect(Collectors.toSet());
        Map<Long, Property> properties = roomService.resolvePropertiesByIds(propertyIds);
        Map<Long, List<RoomAttributeSummaryDto>> attrsByRoom = loadAttributesByRoom(rooms.getContent());
        Map<Long, List<RoomPhotoDto>> photosByRoom = loadPhotosByRoom(rooms.getContent());
        return rooms.map(room -> {
            RoomResponseDto dto = RoomResponseDto.fromPublic(room, properties.get(room.getPropertyId()));
            dto.setAttributes(attrsByRoom.getOrDefault(room.getId(), List.of()));
            dto.setPhotos(photosByRoom.getOrDefault(room.getId(), List.of()));
            return dto;
        });
    }

    private RoomResponseDto mapOperationalRoomToDto(Room room, Authentication authentication, UserPrincipal principal) {
        Role callerRole = extractCallerRole(authentication, principal);
        Map<Long, Property> properties = roomService.resolvePropertiesByIds(Set.of(room.getPropertyId()));
        RoomResponseDto dto = RoomResponseDto.fromOperational(room, properties.get(room.getPropertyId()), callerRole);
        enrichAttributesAndPhotos(List.of(room), Map.of(room.getId(), dto));
        return dto;
    }

    private Page<RoomResponseDto> mapOperationalPageToDto(Page<Room> rooms, Authentication authentication, UserPrincipal principal) {
        Role callerRole = extractCallerRole(authentication, principal);
        Set<Long> propertyIds = rooms.getContent().stream()
            .map(Room::getPropertyId)
            .collect(Collectors.toSet());
        Map<Long, Property> properties = roomService.resolvePropertiesByIds(propertyIds);
        Map<Long, List<RoomAttributeSummaryDto>> attrsByRoom = loadAttributesByRoom(rooms.getContent());
        Map<Long, List<RoomPhotoDto>> photosByRoom = loadPhotosByRoom(rooms.getContent());
        return rooms.map(room -> {
            RoomResponseDto dto = RoomResponseDto.fromOperational(room, properties.get(room.getPropertyId()), callerRole);
            dto.setAttributes(attrsByRoom.getOrDefault(room.getId(), List.of()));
            dto.setPhotos(photosByRoom.getOrDefault(room.getId(), List.of()));
            return dto;
        });
    }

    private Map<Long, List<RoomAttributeSummaryDto>> loadAttributesByRoom(List<Room> rooms) {
        if (roomMerchandisingService == null || rooms == null || rooms.isEmpty()) {
            return Map.of();
        }
        Set<Long> roomIds = rooms.stream().map(Room::getId).collect(Collectors.toSet());
        return roomMerchandisingService.getAttributeSummariesByRoomIds(roomIds);
    }

    private Map<Long, List<RoomPhotoDto>> loadPhotosByRoom(List<Room> rooms) {
        if (roomPhotoService == null || rooms == null || rooms.isEmpty()) {
            return Map.of();
        }
        Map<Long, UUID> roomPublicIdsByRoomId = rooms.stream()
            .collect(Collectors.toMap(Room::getId, Room::getPublicId, (a, b) -> a));
        return roomPhotoService.getActivePhotosByRoomIds(roomPublicIdsByRoomId);
    }

    private void enrichAttributesAndPhotos(List<Room> rooms, Map<Long, RoomResponseDto> dtoByRoomId) {
        Map<Long, List<RoomAttributeSummaryDto>> attrsByRoom = loadAttributesByRoom(rooms);
        Map<Long, List<RoomPhotoDto>> photosByRoom = loadPhotosByRoom(rooms);
        for (Room room : rooms) {
            RoomResponseDto dto = dtoByRoomId.get(room.getId());
            if (dto != null) {
                dto.setAttributes(attrsByRoom.getOrDefault(room.getId(), List.of()));
                dto.setPhotos(photosByRoom.getOrDefault(room.getId(), List.of()));
            }
        }
    }

    private Role extractCallerRole(Authentication authentication, UserPrincipal principal) {
        if (principal != null && principal.getDomainRole() != null) {
            return principal.getDomainRole();
        }
        if (authentication != null) {
            for (var authority : authentication.getAuthorities()) {
                String name = authority.getAuthority();
                if (name != null && name.startsWith("ROLE_")) {
                    try {
                        return Role.valueOf(name.substring("ROLE_".length()));
                    } catch (IllegalArgumentException ignored) {
                        // Continue scanning authorities
                    }
                }
            }
        }
        return null;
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
        @jakarta.validation.constraints.Size(max = 500, message = "Notes must not exceed 500 characters")
        private String notes;
        @jakarta.validation.constraints.Size(max = 160, message = "Update reason must not exceed 160 characters")
        private String updateReason;

        public RoomStatus getNewStatus() { return newStatus; }
        public void setNewStatus(RoomStatus newStatus) { this.newStatus = newStatus; }
        public String getNotes() { return notes; }
        public void setNotes(String notes) { this.notes = notes; }
        public String getUpdateReason() { return updateReason; }
        public void setUpdateReason(String updateReason) { this.updateReason = updateReason; }
    }
}
