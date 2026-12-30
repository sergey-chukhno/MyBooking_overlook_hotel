//Room Management - CRUD operations for rooms
//Availability Calculation - Check room availability for dates
//Status Management - Update room status (clean, dirty, out of service)
//Equipment Management - Manage room equipment
//Photo Management - Handle room photos
//Search & Filtering - Find rooms by criteria

package com.MyBooking.room.service;

import com.MyBooking.room.domain.*;
import com.MyBooking.room.repository.*;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.domain.Role;
import com.MyBooking.common.port.ReservationLookupPort;
import com.MyBooking.common.port.UserIdentityPort;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.ConflictException;
import com.MyBooking.common.exception.NotFoundException;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@Transactional
public class RoomService {

    @Autowired
    private RoomRepository roomRepository;

    @Autowired(required = false)
    private PropertyRepository propertyRepository;
    
    @Autowired
    private EquipmentRepository equipmentRepository;
    
    @Autowired
    private RoomPhotoRepository roomPhotoRepository;
    
    @Autowired
    private RoomStatusUpdateRepository roomStatusUpdateRepository;
    
    @Autowired
    private ReservationLookupPort reservationLookupPort;
    
    @Autowired
    private UserIdentityPort userIdentityPort;

    @Autowired(required = false)
    private MediaUrlValidator mediaUrlValidator;

    @Autowired(required = false)
    private org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;

    @Autowired(required = false)
    private org.springframework.transaction.PlatformTransactionManager transactionManager;

    // ========== ROOM MANAGEMENT ==========

    /**
     * Create a new room (defaults to flagship property #1 for legacy callers).
     */
    public Room createRoom(String number, RoomType roomType, BigDecimal price,
                          String currency, Integer capacity, String description) {
        return createRoom(1L, number, roomType, price, currency, capacity, description, null, null, null, null, null);
    }

    /**
     * P4-W4-T01: Create a new room scoped to a specific property with optional physical hierarchy fields.
     */
    public Room createRoom(Long propertyId, String number, RoomType roomType, BigDecimal price,
                          String currency, Integer capacity, String description,
                          String building, String wing, Integer floor,
                          BigDecimal areaSqm, String bedConfiguration) {
        String normalizedNumber = normalizeRoomNumber(number);
        String normalizedCurrency = normalizeCurrency(currency);
        validateRoomPriceAndCapacity(price, capacity);
        validateHierarchyFields(floor, areaSqm);
        Long resolvedPropertyId = propertyId != null ? propertyId : 1L;
        // Validate room number uniqueness strictly within the target property
        if (roomRepository.existsByPropertyIdAndNumber(resolvedPropertyId, normalizedNumber)) {
            throw new ConflictException("Room number already exists: " + normalizedNumber);
        }

        Room room = new Room();
        room.setPropertyId(resolvedPropertyId);
        room.setNumber(normalizedNumber);
        room.setRoomType(roomType);
        room.setPrice(price);
        room.setCurrency(normalizedCurrency);
        room.setCapacity(capacity);
        room.setDescription(description);
        room.setBuilding(normalizeOptional(building));
        room.setWing(normalizeOptional(wing));
        room.setFloor(floor);
        room.setAreaSqm(areaSqm);
        room.setBedConfiguration(normalizeOptional(bedConfiguration));
        room.setStatus(RoomStatus.AVAILABLE);

        try {
            return roomRepository.save(room);
        } catch (DataIntegrityViolationException ex) {
            if (isRoomNumberUniqueViolation(ex)) {
                throw new ConflictException("Room number already exists: " + normalizedNumber, ex);
            }
            throw ex;
        }
    }

    /**
     * P4-W4-T01: Resolve internal property ID from external UUIDv7 {@code publicId} (anti-oracle 404).
     */
    @Transactional(readOnly = true)
    public Long resolvePropertyIdByPublicId(UUID propertyPublicId) {
        if (propertyRepository == null) {
            throw HotelSecurityEvaluator.resourceNotFound();
        }
        return propertyRepository.findByPublicId(propertyPublicId)
            .map(Property::getId)
            .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    /**
     * P4-W4-T01: Batch-load properties by internal IDs to enrich {@code RoomResponseDto} with zero N+1 queries.
     */
    @Transactional(readOnly = true)
    public Map<Long, Property> resolvePropertiesByIds(Collection<Long> propertyIds) {
        if (propertyRepository == null || propertyIds == null || propertyIds.isEmpty()) {
            return Map.of();
        }
        return propertyRepository.findAllById(propertyIds).stream()
            .collect(Collectors.toMap(Property::getId, Function.identity()));
    }

    /**
     * Get room by ID
     */
    @Transactional(readOnly = true)
    public Room getRoomById(Long roomId) {
        return roomRepository.findById(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with ID: " + roomId));
    }

    /**
     * IDP-T08: Get room by external UUIDv7 {@code publicId} (uniform anti-oracle 404).
     */
    @Transactional(readOnly = true)
    public Room getRoomByPublicId(UUID roomPublicId) {
        return roomRepository.findByPublicId(roomPublicId)
            .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    /**
     * IDP-T08: Update room by external UUIDv7 {@code publicId}.
     */
    public Room updateRoomByPublicId(
            UUID roomPublicId,
            String number,
            RoomType roomType,
            BigDecimal price,
            String currency,
            Integer capacity,
            String description,
            RoomStatus status
    ) {
        Room room = getRoomByPublicId(roomPublicId);
        return updateRoom(room.getId(), number, roomType, price, currency, capacity, description, status);
    }

    /**
     * P4-W4-T01: Update room and physical hierarchy fields by external UUIDv7 {@code publicId}.
     */
    public Room updateRoomByPublicId(
            UUID roomPublicId,
            String number,
            RoomType roomType,
            BigDecimal price,
            String currency,
            Integer capacity,
            String description,
            RoomStatus status,
            String building,
            String wing,
            Integer floor,
            BigDecimal areaSqm,
            String bedConfiguration
    ) {
        Room room = getRoomByPublicId(roomPublicId);
        return updateRoom(room.getId(), number, roomType, price, currency, capacity, description, status,
            building, wing, floor, areaSqm, bedConfiguration);
    }

    /**
     * IDP-T08: Soft-delete room by external UUIDv7 {@code publicId}.
     */
    public void deleteRoomByPublicId(UUID roomPublicId) {
        Room room = getRoomByPublicId(roomPublicId);
        deleteRoom(room.getId());
    }

    /**
     * IDP-T08: Update room status by external UUIDv7 {@code publicId}.
     */
    public Room updateRoomStatusByPublicId(UUID roomPublicId, RoomStatus newStatus, User updatedBy) {
        Room room = getRoomByPublicId(roomPublicId);
        return updateRoomStatus(room.getId(), newStatus, updatedBy);
    }

    /**
     * IDP-T08: Check room availability for dates by external UUIDv7 {@code publicId}.
     */
    @Transactional(readOnly = true)
    public boolean isRoomAvailableByPublicId(UUID roomPublicId, LocalDate checkIn, LocalDate checkOut) {
        Room room = getRoomByPublicId(roomPublicId);
        return isRoomAvailable(room.getId(), checkIn, checkOut);
    }

    /**
     * IDP-T08: Get room availability status string by external UUIDv7 {@code publicId}.
     */
    @Transactional(readOnly = true)
    public String getRoomAvailabilityStatusByPublicId(UUID roomPublicId) {
        Room room = getRoomByPublicId(roomPublicId);
        return getRoomAvailabilityStatus(room.getId());
    }

    /**
     * Get room by room number
     */
    @Transactional(readOnly = true)
    public Room getRoomByNumber(String number) {
        return roomRepository.findByNumber(number)
            .orElseThrow(() -> new NotFoundException("Room not found with number: " + number));
    }

    /**
     * Update room information (legacy overload preserving existing hierarchy fields).
     */
    public Room updateRoom(Long roomId, String number, RoomType roomType,
                          BigDecimal price, String currency, Integer capacity, String description, RoomStatus status) {
        return updateRoomWithPatch(roomId, number, roomType, price, currency, capacity, description, status,
            false, null, false, null, false, null, false, null, false, null);
    }

    /**
     * P4-W4-T01: Update room information and all physical hierarchy fields.
     */
    public Room updateRoom(Long roomId, String number, RoomType roomType,
                          BigDecimal price, String currency, Integer capacity, String description, RoomStatus status,
                          String building, String wing, Integer floor, BigDecimal areaSqm, String bedConfiguration) {
        return updateRoomWithPatch(roomId, number, roomType, price, currency, capacity, description, status,
            true, building, true, wing, true, floor, true, areaSqm, true, bedConfiguration);
    }

    /**
     * P4-W4-T01: Update room information with explicit field-presence flags so omitted JSON keys
     * preserve existing DB hierarchy values while explicit {@code null} or blank strings clear them.
     */
    public Room updateRoomWithPatch(Long roomId, String number, RoomType roomType,
                                   BigDecimal price, String currency, Integer capacity, String description, RoomStatus status,
                                   boolean buildingProvided, String building,
                                   boolean wingProvided, String wing,
                                   boolean floorProvided, Integer floor,
                                   boolean areaSqmProvided, BigDecimal areaSqm,
                                   boolean bedConfigurationProvided, String bedConfiguration) {
        return updateRoomWithPatch(roomId, number, roomType, price, currency, capacity, description, status,
            buildingProvided, building, wingProvided, wing, floorProvided, floor,
            areaSqmProvided, areaSqm, bedConfigurationProvided, bedConfiguration, null);
    }

    /**
     * P4-W4-T02: Patch room metadata and record an audit {@link RoomStatusUpdate} row whenever
     * coarse {@code status} changes with a non-null {@code statusActor}.
     */
    public Room updateRoomWithPatch(Long roomId, String number, RoomType roomType,
                                   BigDecimal price, String currency, Integer capacity, String description, RoomStatus status,
                                   boolean buildingProvided, String building,
                                   boolean wingProvided, String wing,
                                   boolean floorProvided, Integer floor,
                                   boolean areaSqmProvided, BigDecimal areaSqm,
                                   boolean bedConfigurationProvided, String bedConfiguration,
                                   User statusActor) {
        String normalizedNumber = normalizeRoomNumber(number);
        String normalizedCurrency = normalizeCurrency(currency);
        validateRoomPriceAndCapacity(price, capacity);
        validateHierarchyFields(floorProvided ? floor : null, areaSqmProvided ? areaSqm : null);
        Room room = roomRepository.findByIdForUpdate(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with id: " + roomId));

        // Check if room number is being changed and if it's unique within the same property
        if (!room.getNumber().equals(normalizedNumber)
                && roomRepository.existsByPropertyIdAndNumber(room.getPropertyId(), normalizedNumber)) {
            throw new ConflictException("Room number already exists: " + normalizedNumber);
        }

        ensureNoActiveReservationsForOutOfService(roomId, status);

        if (reservationLookupPort.hasActiveConfirmedReservationExceedingCapacity(roomId, LocalDate.now(), capacity)) {
            throw new BusinessRuleException("Cannot reduce room capacity below active reservation guest count");
        }

        RoomStatus oldStatus = room.getStatus();
        OperationalRoomStatus oldOp = effectiveOperationalStatus(room);

        room.setNumber(normalizedNumber);
        room.setRoomType(roomType);
        room.setPrice(price);
        room.setCurrency(normalizedCurrency);
        room.setCapacity(capacity);
        room.setDescription(description);
        room.setStatus(status);
        OperationalRoomStatus newOp = effectiveOperationalStatus(room);
        if (buildingProvided) {
            room.setBuilding(normalizeOptional(building));
        }
        if (wingProvided) {
            room.setWing(normalizeOptional(wing));
        }
        if (floorProvided) {
            room.setFloor(floor);
        }
        if (areaSqmProvided) {
            room.setAreaSqm(areaSqm);
        }
        if (bedConfigurationProvided) {
            room.setBedConfiguration(normalizeOptional(bedConfiguration));
        }

        Room savedRoom;
        try {
            savedRoom = roomRepository.save(room);
        } catch (DataIntegrityViolationException ex) {
            if (isRoomNumberUniqueViolation(ex)) {
                throw new ConflictException("Room number already exists: " + normalizedNumber, ex);
            }
            throw ex;
        }

        if (statusActor != null && oldStatus != status) {
            logRoomStatusUpdate(
                savedRoom, oldStatus, status, oldOp, newOp,
                "Catalog status updated", statusActor
            );
        }
        return savedRoom;
    }

    /**
     * Delete room (soft delete by setting status to OUT_OF_SERVICE)
     */
    public void deleteRoom(Long roomId) {
        Room room = roomRepository.findByIdForUpdate(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with id: " + roomId));
        if (reservationLookupPort.hasActiveConfirmedReservation(roomId, LocalDate.now())) {
            throw new BusinessRuleException("Cannot take room out of service while active or upcoming confirmed reservations exist.");
        }
        room.setStatus(RoomStatus.OUT_OF_SERVICE);
        roomRepository.save(room);
    }

    /**
     * Get all rooms with pagination
     */
    @Transactional(readOnly = true)
    public Page<Room> getAllRooms(Pageable pageable) {
        return roomRepository.findAll(pageable);
    }

    // ========== ROOM AVAILABILITY ==========

    /**
     * Check if room is available for given dates
     */
    @Transactional(readOnly = true)
    public boolean isRoomAvailable(Long roomId, LocalDate checkIn, LocalDate checkOut) {
        if (checkIn == null || checkOut == null || !checkOut.isAfter(checkIn)) {
            throw new BusinessRuleException("Check-out date must be after check-in date");
        }
        Room room = getRoomById(roomId);
        
        // Rooms that are out of service cannot be reserved for any dates
        if (room.getStatus() == RoomStatus.OUT_OF_SERVICE) {
            return false;
        }
        
        // Check for overlapping reservations using aggregate count
        return !reservationLookupPort.hasConflictingReservations(roomId, checkIn, checkOut);
    }

    /**
     * Get available rooms for given dates
     */
    @Transactional(readOnly = true)
    public List<Room> getAvailableRooms(LocalDate checkIn, LocalDate checkOut, 
                                       RoomType roomType, Integer minCapacity) {
        validateDateRange(checkIn, checkOut);
        return roomRepository.findAvailableRooms(checkIn, checkOut, roomType, minCapacity);
    }

    /**
     * Get room availability status
     */
    @Transactional(readOnly = true)
    public String getRoomAvailabilityStatus(Long roomId) {
        Room room = getRoomById(roomId);
        
        if (room.getStatus() == RoomStatus.OUT_OF_SERVICE) {
            return "OUT_OF_SERVICE";
        }
        
        if (room.getStatus() == RoomStatus.OCCUPIED) {
            return "OCCUPIED";
        }
        
        if (room.getStatus() == RoomStatus.AVAILABLE) {
            return "AVAILABLE";
        }
        
        return "UNKNOWN";
    }

    // ========== ROOM STATUS MANAGEMENT ==========

    /**
     * Update room status
     */
    @Transactional
    public Room updateRoomStatus(Long roomId, RoomStatus newStatus, User updatedBy) {
        Room room = roomRepository.findByIdForUpdate(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with id: " + roomId));
        ensureNoActiveReservationsForOutOfService(roomId, newStatus);
        
        RoomStatus oldStatus = room.getStatus();
        OperationalRoomStatus oldOp = effectiveOperationalStatus(room);
        room.setStatus(newStatus);
        OperationalRoomStatus newOp = effectiveOperationalStatus(room);
        Room savedRoom = roomRepository.save(room);
        
        // Log status update
        logRoomStatusUpdate(room, oldStatus, newStatus, oldOp, newOp, "Status updated", updatedBy);
        
        return savedRoom;
    }

    /**
     * Update room status with notes and reason
     */
    public Room updateRoomStatus(Long roomId, RoomStatus newStatus, User updatedBy, String notes, String updateReason) {
        Room room = roomRepository.findByIdForUpdate(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with id: " + roomId));
        ensureNoActiveReservationsForOutOfService(roomId, newStatus);
        RoomStatus oldStatus = room.getStatus();
        OperationalRoomStatus oldOp = effectiveOperationalStatus(room);
        
        room.setStatus(newStatus);
        OperationalRoomStatus newOp = effectiveOperationalStatus(room);
        Room savedRoom = roomRepository.save(room);
        
        // Log status change with user context, notes, and reason
        logRoomStatusUpdateWithDetails(room, oldStatus, newStatus, oldOp, newOp, updateReason, updatedBy, notes);
        
        return savedRoom;
    }

    /**
     * Mark room as available
     */
    public Room markRoomAsAvailable(Long roomId, User updatedBy) {
        return updateRoomStatus(roomId, RoomStatus.AVAILABLE, updatedBy);
    }

    /**
     * Mark room as occupied
     */
    public Room markRoomAsOccupied(Long roomId, User updatedBy) {
        return updateRoomStatus(roomId, RoomStatus.OCCUPIED, updatedBy);
    }

    /**
     * Mark room as out of service
     */
    public Room markRoomAsOutOfService(Long roomId, String reason, User updatedBy) {
        Room room = roomRepository.findByIdForUpdate(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with id: " + roomId));
        if (reservationLookupPort.hasActiveConfirmedReservation(roomId, LocalDate.now())) {
            throw new BusinessRuleException("Cannot mark room as out of service while it has active or future confirmed reservations");
        }
        RoomStatus oldStatus = room.getStatus();
        OperationalRoomStatus oldOp = effectiveOperationalStatus(room);
        
        room.setStatus(RoomStatus.OUT_OF_SERVICE);
        OperationalRoomStatus newOp = effectiveOperationalStatus(room);
        Room savedRoom = roomRepository.save(room);
        
        // Log status change with reason and user context
        logRoomStatusUpdate(room, oldStatus, RoomStatus.OUT_OF_SERVICE, oldOp, newOp, reason, updatedBy);
        
        return savedRoom;
    }

    // ========== 7-STATE OPERATIONAL ROOM MACHINE (P4-W4-T02) ==========

    /**
     * Transitions a room through the role-guarded 7-state operational status machine,
     * atomically projecting onto coarse {@link RoomStatus} and appending an audit record.
     */
    @Transactional
    public Room transitionOperationalStatus(
            Long roomId,
            OperationalRoomStatus newOperationalStatus,
            Role callerRole,
            User actor,
            String reason,
            String notes
    ) {
        Room room = roomRepository.findByIdForUpdate(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with id: " + roomId));

        OperationalRoomStatus currentOp = effectiveOperationalStatus(room);
        String normalizedReason = normalizeOptional(reason);
        String normalizedNotes = normalizeOptional(notes);

        if (normalizedReason != null && normalizedReason.length() > 160) {
            throw new BusinessRuleException("Reason must not exceed 160 characters");
        }
        if (normalizedNotes != null && normalizedNotes.length() > 500) {
            throw new BusinessRuleException("Notes must not exceed 500 characters");
        }

        RoomOperationalStateMachine.validateTransition(currentOp, newOperationalStatus, callerRole, normalizedReason);

        RoomStatus oldCoarse = room.getStatus();
        RoomStatus targetCoarse = newOperationalStatus.toCoarseStatus();
        if (newOperationalStatus.isBlocked() && !currentOp.isBlocked()) {
            ensureNoActiveReservationsForOutOfService(roomId, targetCoarse);
        }

        room.applyOperationalStatus(newOperationalStatus);
        Room savedRoom = roomRepository.save(room);

        String auditReason = normalizedReason != null
            ? normalizedReason
            : "Status transitioned " + currentOp + " -> " + newOperationalStatus;
        logRoomStatusUpdateWithDetails(
            savedRoom, oldCoarse, targetCoarse, currentOp, newOperationalStatus,
            auditReason, actor, normalizedNotes
        );
        return savedRoom;
    }

    /**
     * Returns paginated property-scoped operational status history for a room.
     */
    @Transactional(readOnly = true)
    public Page<RoomStatusUpdate> getRoomStatusHistory(Long roomId, Long propertyId, Pageable pageable) {
        return roomStatusUpdateRepository.findByRoomIdAndPropertyIdOrderByUpdatedAtDescIdDesc(
            roomId, propertyId, pageable
        );
    }

    /**
     * Maps a legacy coarse {@link RoomStatus} update request onto its safe target
     * {@link OperationalRoomStatus} so legacy endpoints still flow through
     * {@link RoomOperationalStateMachine}.
     */
    public OperationalRoomStatus resolveLegacyCoarseTarget(
            OperationalRoomStatus currentOp,
            RoomStatus requestedCoarse,
            Role callerRole
    ) {
        if (requestedCoarse == null) {
            throw new BusinessRuleException("New status is required");
        }
        return switch (requestedCoarse) {
            case OUT_OF_SERVICE -> (callerRole == Role.FRONT_DESK || callerRole == Role.EMPLOYEE)
                ? OperationalRoomStatus.OOS
                : OperationalRoomStatus.OOO;
            case OCCUPIED -> OperationalRoomStatus.OC;
            case AVAILABLE -> {
                if (currentOp == OperationalRoomStatus.OC
                        || currentOp == OperationalRoomStatus.OD
                        || currentOp == OperationalRoomStatus.OOO
                        || currentOp == OperationalRoomStatus.OOS) {
                    yield OperationalRoomStatus.VD;
                }
                if (currentOp == OperationalRoomStatus.VD && callerRole == Role.HOUSEKEEPING) {
                    yield OperationalRoomStatus.VC;
                }
                yield OperationalRoomStatus.INS;
            }
        };
    }

    /**
     * Automated Night Audit stayover rollover (system actor, {@code isAutomatic = true}).
     */
    @Transactional
    public int runStayoverDirtyRolloverForProperty(Long propertyId, String reason) {
        return runStayoverDirtyRolloverForProperty(propertyId, reason, null, true);
    }

    /**
     * Automated Night Audit or supervised manual stayover rollover: transitions all in-house
     * {@code OC} rooms in the given property to {@code OD}, attributing the actual manager/admin
     * actor when manually triggered ({@code automatic = false}).
     */
    @Transactional
    public int runStayoverDirtyRolloverForProperty(Long propertyId, String reason, User actor, boolean automatic) {
        if (propertyId == null) {
            return 0;
        }
        String normalized = normalizeOptional(reason);
        if (normalized != null && normalized.length() > 160) {
            throw new BusinessRuleException("Reason must not exceed 160 characters");
        }
        String auditReason = normalized != null ? normalized : "Night Audit daily stayover rollover";
        List<Room> occupiedCleanRooms = roomRepository.findByPropertyIdAndOperationalStatusForUpdate(
            propertyId, OperationalRoomStatus.OC
        );
        if (occupiedCleanRooms.isEmpty()) {
            return 0;
        }
        boolean isAuto = automatic || actor == null;
        User resolvedActor = isAuto ? getSystemUser() : actor;
        for (Room room : occupiedCleanRooms) {
            RoomStatus oldCoarse = room.getStatus();
            room.applyOperationalStatus(OperationalRoomStatus.OD);
            roomRepository.save(room);

            RoomStatusUpdate statusUpdate = new RoomStatusUpdate();
            statusUpdate.setRoom(room);
            statusUpdate.setPropertyId(room.getPropertyId());
            statusUpdate.setPreviousStatus(oldCoarse);
            statusUpdate.setNewStatus(OperationalRoomStatus.OD.toCoarseStatus());
            statusUpdate.setPreviousOperationalStatus(OperationalRoomStatus.OC);
            statusUpdate.setNewOperationalStatus(OperationalRoomStatus.OD);
            statusUpdate.setUpdateReason(auditReason);
            statusUpdate.setUpdatedBy(resolvedActor);
            statusUpdate.setIsAutomatic(isAuto);
            roomStatusUpdateRepository.save(statusUpdate);
        }
        return occupiedCleanRooms.size();
    }

    // ========== AUTOMATIC STATUS UPDATES (SYSTEM-TRIGGERED) ==========

    /**
     * Update room status automatically (system-triggered)
     * Used for reservation lifecycle events, check-in/check-out, etc.
     */
    public Room updateRoomStatusAutomatically(Long roomId, RoomStatus newStatus, String reason) {
        Room room = roomRepository.findByIdForUpdate(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with id: " + roomId));
        ensureNoActiveReservationsForOutOfService(roomId, newStatus);
        RoomStatus oldStatus = room.getStatus();
        OperationalRoomStatus oldOp = effectiveOperationalStatus(room);
        
        room.setStatus(newStatus);
        OperationalRoomStatus newOp = effectiveOperationalStatus(room);
        Room savedRoom = roomRepository.save(room);
        
        // Log automatic status change
        logAutomaticStatusUpdate(room, oldStatus, newStatus, oldOp, newOp, reason);
        
        return savedRoom;
    }

    /**
     * Mark room as occupied automatically (check-in)
     */
    public Room markRoomAsOccupiedAutomatically(Long roomId, String reason) {
        return updateRoomStatusAutomatically(roomId, RoomStatus.OCCUPIED, reason);
    }

    /**
     * Mark room as available automatically (check-out)
     */
    public Room markRoomAsAvailableAutomatically(Long roomId, String reason) {
        return updateRoomStatusAutomatically(roomId, RoomStatus.AVAILABLE, reason);
    }

    // ========== EQUIPMENT MANAGEMENT ==========

    /**
     * Add equipment to room
     */
    public Equipment addEquipmentToRoom(Long roomId, String name, EquipmentType type, 
                                      String description, Integer quantity) {
        Room room = getRoomById(roomId);
        
        Equipment equipment = new Equipment(name, type, quantity, null, null);
        equipment.setDescription(description);
        
        return equipmentRepository.save(equipment);
    }

    /**
     * Get room equipment
     * Note: Equipment is not tied to specific rooms in this design
     * This method returns all available equipment
     */
    @Transactional(readOnly = true)
    public List<Equipment> getRoomEquipment(Long roomId) {
        // Verify room exists
        getRoomById(roomId);
        // Return all available equipment since equipment is not room-specific
        return equipmentRepository.findByIsActiveTrue();
    }

    /**
     * Update equipment
     */
    public Equipment updateEquipment(Long equipmentId, String name, EquipmentType type, 
                                   String description, Integer quantity) {
        Equipment equipment = equipmentRepository.findById(equipmentId)
            .orElseThrow(() -> new NotFoundException("Equipment not found with ID: " + equipmentId));
        
        equipment.setName(name);
        equipment.setEquipmentType(type);
        equipment.setDescription(description);
        equipment.setQuantity(quantity);
        
        return equipmentRepository.save(equipment);
    }

    /**
     * Remove equipment from room
     */
    public void removeEquipment(Long equipmentId) {
        Equipment equipment = equipmentRepository.findById(equipmentId)
            .orElseThrow(() -> new NotFoundException("Equipment not found with ID: " + equipmentId));
        
        equipmentRepository.delete(equipment);
    }

    // ========== PHOTO MANAGEMENT ==========

    /**
     * Add photo to room
     */
    public RoomPhoto addRoomPhoto(Long roomId, String imageUrl, String caption, boolean isPrimary) {
        Room room = roomRepository.findByIdForUpdate(roomId)
            .orElseThrow(() -> new NotFoundException("Room not found with ID: " + roomId));

        String validatedUrl = mediaUrlValidator != null
            ? mediaUrlValidator.validateAndNormalize(imageUrl, RoomPhotoType.STANDARD)
            : imageUrl;
        
        // If this is set as primary, unset other primary photos and flush before inserting
        if (isPrimary) {
            Optional<RoomPhoto> existingPrimary = roomPhotoRepository.findByRoomAndIsPrimaryTrue(room);
            if (existingPrimary.isPresent()) {
                RoomPhoto primaryPhoto = existingPrimary.get();
                primaryPhoto.setIsPrimary(false);
                roomPhotoRepository.save(primaryPhoto);
                roomPhotoRepository.flush();
            }
        }
        
        // Get next display order
        Integer nextOrder = roomPhotoRepository.findNextDisplayOrderForRoom(room);
        if (nextOrder == null) {
            nextOrder = 1;
        }
        
        RoomPhoto photo = new RoomPhoto(validatedUrl, room, nextOrder, caption);
        photo.setIsPrimary(isPrimary);
        
        return roomPhotoRepository.save(photo);
    }

    /**
     * Get room photos
     */
    @Transactional(readOnly = true)
    public List<RoomPhoto> getRoomPhotos(Long roomId) {
        Room room = getRoomById(roomId);
        return roomPhotoRepository.findByRoomOrderByDisplayOrderAsc(room);
    }

    /**
     * Set primary photo
     */
    public RoomPhoto setPrimaryPhoto(Long photoId) {
        RoomPhoto photo = roomPhotoRepository.findById(photoId)
            .orElseThrow(() -> new NotFoundException("Photo not found with ID: " + photoId));

        // Lock room to serialize primary photo transitions
        Room lockedRoom = roomRepository.findByIdForUpdate(photo.getRoom().getId())
            .orElseThrow(() -> new NotFoundException("Room not found with ID: " + photo.getRoom().getId()));
        
        // Unset other primary photos for this room and flush before promoting
        Optional<RoomPhoto> existingPrimary = roomPhotoRepository.findByRoomAndIsPrimaryTrue(lockedRoom);
        if (existingPrimary.isPresent() && !Objects.equals(existingPrimary.get().getId(), photo.getId())) {
            RoomPhoto primaryPhoto = existingPrimary.get();
            primaryPhoto.setIsPrimary(false);
            roomPhotoRepository.save(primaryPhoto);
            roomPhotoRepository.flush();
        }
        
        // Set this photo as primary
        photo.setIsPrimary(true);
        return roomPhotoRepository.save(photo);
    }

    /**
     * Remove room photo
     */
    public void removeRoomPhoto(Long photoId) {
        RoomPhoto photo = roomPhotoRepository.findById(photoId)
            .orElseThrow(() -> new NotFoundException("Photo not found with ID: " + photoId));
        
        roomPhotoRepository.delete(photo);
    }

    // ========== SEARCH AND FILTERING ==========

    /**
     * Search rooms by criteria
     */
    @Transactional(readOnly = true)
    public Page<Room> searchRooms(RoomType roomType, BigDecimal minPrice, BigDecimal maxPrice, 
                                 Integer minCapacity, RoomStatus status, Pageable pageable) {
        return roomRepository.findByCriteria(roomType, minCapacity, maxPrice, status, pageable);
    }

    /**
     * Get rooms by type
     */
    @Transactional(readOnly = true)
    public List<Room> getRoomsByType(RoomType roomType) {
        return roomRepository.findByRoomType(roomType);
    }

    /**
     * Get rooms by status
     */
    @Transactional(readOnly = true)
    public List<Room> getRoomsByStatus(RoomStatus status) {
        return roomRepository.findByStatus(status);
    }

    /**
     * Get rooms by price range
     */
    @Transactional(readOnly = true)
    public List<Room> getRoomsByPriceRange(BigDecimal minPrice, BigDecimal maxPrice) {
        return roomRepository.findByPriceBetween(minPrice, maxPrice);
    }

    // ========== STATISTICS AND REPORTING ==========

    /**
     * Get room statistics
     */
    @Transactional(readOnly = true)
    public RoomStatistics getRoomStatistics() {
        long totalRooms = roomRepository.count();
        long availableRooms = roomRepository.countByStatus(RoomStatus.AVAILABLE);
        long occupiedRooms = roomRepository.countByStatus(RoomStatus.OCCUPIED);
        long outOfServiceRooms = roomRepository.countByStatus(RoomStatus.OUT_OF_SERVICE);
        
        return new RoomStatistics(totalRooms, availableRooms, occupiedRooms, outOfServiceRooms);
    }

    /**
     * Get room status history
     */
    @Transactional(readOnly = true)
    public List<RoomStatusUpdate> getRoomStatusHistory(Long roomId) {
        Room room = getRoomById(roomId);
        return roomStatusUpdateRepository.findByRoomOrderByUpdatedAtDesc(room);
    }

    // ========== PRIVATE HELPER METHODS ==========

    /**
     * Log room status update with user context
     */
    private void logRoomStatusUpdate(Room room, RoomStatus oldStatus, RoomStatus newStatus,
                                     OperationalRoomStatus oldOp, OperationalRoomStatus newOp,
                                     String reason, User updatedBy) {
        RoomStatusUpdate statusUpdate = new RoomStatusUpdate();
        statusUpdate.setRoom(room);
        statusUpdate.setPropertyId(room.getPropertyId());
        statusUpdate.setPreviousStatus(oldStatus);
        statusUpdate.setNewStatus(newStatus);
        statusUpdate.setPreviousOperationalStatus(oldOp);
        statusUpdate.setNewOperationalStatus(newOp);
        statusUpdate.setUpdateReason(reason);
        statusUpdate.setUpdatedBy(updatedBy);
        statusUpdate.setIsAutomatic(false); // Manual update
        
        roomStatusUpdateRepository.save(statusUpdate);
    }

    private void logRoomStatusUpdateWithDetails(Room room, RoomStatus oldStatus, RoomStatus newStatus,
                                                OperationalRoomStatus oldOp, OperationalRoomStatus newOp,
                                                String reason, User updatedBy, String notes) {
        RoomStatusUpdate statusUpdate = new RoomStatusUpdate();
        statusUpdate.setRoom(room);
        statusUpdate.setPropertyId(room.getPropertyId());
        statusUpdate.setPreviousStatus(oldStatus);
        statusUpdate.setNewStatus(newStatus);
        statusUpdate.setPreviousOperationalStatus(oldOp);
        statusUpdate.setNewOperationalStatus(newOp);
        statusUpdate.setUpdateReason(reason);
        statusUpdate.setUpdatedBy(updatedBy);
        statusUpdate.setNotes(notes);
        statusUpdate.setIsAutomatic(false); // Manual update
        
        roomStatusUpdateRepository.save(statusUpdate);
    }

    /**
     * Log automatic room status update (system-triggered)
     */
    private void logAutomaticStatusUpdate(Room room, RoomStatus oldStatus, RoomStatus newStatus,
                                          OperationalRoomStatus oldOp, OperationalRoomStatus newOp,
                                          String reason) {
        // Get or create system user for automatic updates
        User systemUser = getSystemUser();
        
        RoomStatusUpdate statusUpdate = new RoomStatusUpdate();
        statusUpdate.setRoom(room);
        statusUpdate.setPropertyId(room.getPropertyId());
        statusUpdate.setPreviousStatus(oldStatus);
        statusUpdate.setNewStatus(newStatus);
        statusUpdate.setPreviousOperationalStatus(oldOp);
        statusUpdate.setNewOperationalStatus(newOp);
        statusUpdate.setUpdateReason(reason);
        statusUpdate.setUpdatedBy(systemUser);
        statusUpdate.setIsAutomatic(true); // Mark as automatic update
        
        roomStatusUpdateRepository.save(statusUpdate);
    }

    private OperationalRoomStatus effectiveOperationalStatus(Room room) {
        return room.getOperationalStatus() != null
            ? room.getOperationalStatus()
            : OperationalRoomStatus.fromCoarseDefault(room.getStatus());
    }

    /**
     * Get or create system user for automatic updates
     */
    private User getSystemUser() {
        // Try to find existing system user
        Optional<User> systemUser = userIdentityPort.findByEmail("system@hotel.com");
        
        if (systemUser.isPresent()) {
            return systemUser.get();
        }
        
        // Create system user if it doesn't exist
        User newSystemUser = new User();
        newSystemUser.setEmail("system@hotel.com");
        newSystemUser.setFirstName("System");
        newSystemUser.setLastName("User");
        newSystemUser.setPhone("+1234567890"); // System user phone
        newSystemUser.setAddress("Hotel System"); // System user address
        newSystemUser.setBirthDate(java.time.LocalDate.of(2000, 1, 1)); // System user birth date
        newSystemUser.setRole(Role.ADMIN);
        String rawPassword = java.util.UUID.randomUUID().toString();
        newSystemUser.setPassword(passwordEncoder != null ? passwordEncoder.encode(rawPassword) : rawPassword);
        
        if (transactionManager != null) {
            org.springframework.transaction.support.TransactionTemplate requiresNewTx =
                new org.springframework.transaction.support.TransactionTemplate(transactionManager);
            requiresNewTx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            try {
                return requiresNewTx.execute(status -> userIdentityPort.save(newSystemUser));
            } catch (org.springframework.dao.DataIntegrityViolationException ex) {
                return userIdentityPort.findByEmail("system@hotel.com").orElseThrow(() -> ex);
            }
        }
        try {
            return userIdentityPort.save(newSystemUser);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            return userIdentityPort.findByEmail("system@hotel.com").orElseThrow(() -> ex);
        }
    }

    // ========== INNER CLASSES ==========

    /**
     * Room statistics data class
     */
    public static class RoomStatistics {
        private final long totalRooms;
        private final long availableRooms;
        private final long occupiedRooms;
        private final long outOfServiceRooms;

        public RoomStatistics(long totalRooms, long availableRooms, long occupiedRooms, 
                            long outOfServiceRooms) {
            this.totalRooms = totalRooms;
            this.availableRooms = availableRooms;
            this.occupiedRooms = occupiedRooms;
            this.outOfServiceRooms = outOfServiceRooms;
        }

        // Getters
        public long getTotalRooms() { return totalRooms; }
        public long getAvailableRooms() { return availableRooms; }
        public long getOccupiedRooms() { return occupiedRooms; }
        public long getOutOfServiceRooms() { return outOfServiceRooms; }
    }

    // ========== ADDITIONAL METHODS FOR CONTROLLER ==========

    /**
     * Get available rooms for given dates with pagination
     */
    @Transactional(readOnly = true)
    public Page<Room> getAvailableRoomsForDateRange(LocalDate checkIn, LocalDate checkOut, Pageable pageable) {
        validateDateRange(checkIn, checkOut);
        return roomRepository.findAvailableRoomsForDateRange(checkIn, checkOut, pageable);
    }

    /**
     * Get available rooms for given dates with filters and pagination
     */
    @Transactional(readOnly = true)
    public Page<Room> getAvailableRoomsForDateRangeWithFilters(LocalDate checkIn, LocalDate checkOut, 
                                                          RoomType roomType, Integer minCapacity, Pageable pageable) {
        validateDateRange(checkIn, checkOut);
        return roomRepository.findAvailableRoomsForDateRangeWithFilters(checkIn, checkOut, roomType, minCapacity, pageable);
    }

    private void validateRoomPriceAndCapacity(BigDecimal price, Integer capacity) {
        if (price == null || price.compareTo(new BigDecimal("0.1")) <= 0) {
            throw new BusinessRuleException("Room price must be greater than 0.1");
        }
        if (capacity == null || capacity < 1 || capacity > 10) {
            throw new BusinessRuleException("Room capacity must be between 1 and 10");
        }
    }

    private void validateDateRange(LocalDate checkIn, LocalDate checkOut) {
        if (checkIn == null || checkOut == null || !checkOut.isAfter(checkIn)) {
            throw new BusinessRuleException("Check-out date must be after check-in date");
        }
    }

    private void ensureNoActiveReservationsForOutOfService(Long roomId, RoomStatus status) {
        if (status == RoomStatus.OUT_OF_SERVICE &&
            reservationLookupPort.hasActiveConfirmedReservation(roomId, LocalDate.now())) {
            throw new BusinessRuleException("Cannot mark room as out of service while it has active or future confirmed reservations");
        }
    }

    /**
     * Get rooms by criteria with pagination
     */
    @Transactional(readOnly = true)
    public Page<Room> getRoomsByCriteria(RoomType roomType, Integer minCapacity,
                                   BigDecimal maxPrice, RoomStatus status, Pageable pageable) {
        return roomRepository.findByCriteria(roomType, minCapacity, maxPrice, status, pageable);
    }

    /**
     * P4-W4-T01: Get rooms by property and physical hierarchy criteria (public catalog).
     */
    @Transactional(readOnly = true)
    public Page<Room> getRoomsByHierarchyCriteria(Long propertyId, String building, String wing, Integer floor,
                                                  RoomType roomType, Integer minCapacity, BigDecimal maxPrice,
                                                  RoomStatus status, Pageable pageable) {
        return getRoomsByHierarchyCriteria(
            propertyId, building, wing, floor, roomType, minCapacity, maxPrice, status, null, pageable
        );
    }

    /**
     * P4-W4-T03: Get rooms by hierarchy criteria intersected with optional ABS-filtered {@code allowedRoomIds}.
     */
    @Transactional(readOnly = true)
    public Page<Room> getRoomsByHierarchyCriteria(Long propertyId, String building, String wing, Integer floor,
                                                  RoomType roomType, Integer minCapacity, BigDecimal maxPrice,
                                                  RoomStatus status, Collection<Long> allowedRoomIds,
                                                  Pageable pageable) {
        if (allowedRoomIds != null) {
            if (allowedRoomIds.isEmpty()) {
                return Page.empty(pageable);
            }
            return roomRepository.findByHierarchyCriteriaInRoomIds(
                allowedRoomIds,
                propertyId,
                toLowerOrNull(building),
                toLowerOrNull(wing),
                floor,
                roomType,
                minCapacity,
                maxPrice,
                status,
                pageable
            );
        }
        return roomRepository.findByHierarchyCriteria(
            propertyId,
            toLowerOrNull(building),
            toLowerOrNull(wing),
            floor,
            roomType,
            minCapacity,
            maxPrice,
            status,
            pageable
        );
    }

    /**
     * P4-W4-T01: Get available rooms for dates filtered by property and physical hierarchy.
     */
    @Transactional(readOnly = true)
    public Page<Room> getAvailableRoomsForDateRangeWithHierarchy(LocalDate checkIn, LocalDate checkOut,
                                                                 Long propertyId, String building, String wing,
                                                                 Integer floor, RoomType roomType,
                                                                 Integer minCapacity, BigDecimal maxPrice,
                                                                 Pageable pageable) {
        return getAvailableRoomsForDateRangeWithHierarchy(
            checkIn, checkOut, propertyId, building, wing, floor, roomType, minCapacity, maxPrice, null, pageable
        );
    }

    /**
     * P4-W4-T03: Get available rooms for dates intersected with optional ABS-filtered {@code allowedRoomIds}.
     */
    @Transactional(readOnly = true)
    public Page<Room> getAvailableRoomsForDateRangeWithHierarchy(LocalDate checkIn, LocalDate checkOut,
                                                                 Long propertyId, String building, String wing,
                                                                 Integer floor, RoomType roomType,
                                                                 Integer minCapacity, BigDecimal maxPrice,
                                                                 Collection<Long> allowedRoomIds,
                                                                 Pageable pageable) {
        validateDateRange(checkIn, checkOut);
        if (allowedRoomIds != null) {
            if (allowedRoomIds.isEmpty()) {
                return Page.empty(pageable);
            }
            return roomRepository.findAvailableRoomsForDateRangeWithHierarchyInRoomIds(
                allowedRoomIds,
                checkIn,
                checkOut,
                propertyId,
                toLowerOrNull(building),
                toLowerOrNull(wing),
                floor,
                roomType,
                minCapacity,
                maxPrice,
                pageable
            );
        }
        return roomRepository.findAvailableRoomsForDateRangeWithHierarchy(
            checkIn,
            checkOut,
            propertyId,
            toLowerOrNull(building),
            toLowerOrNull(wing),
            floor,
            roomType,
            minCapacity,
            maxPrice,
            pageable
        );
    }

    /**
     * P4-W4-T01: Search rooms strictly within the caller's authorized property IDs.
     * Short-circuits to an empty page when {@code propertyIds} is empty (PostgreSQL IN-clause safety).
     */
    @Transactional(readOnly = true)
    public Page<Room> searchRoomsForProperties(Set<Long> propertyIds, String number, String building,
                                               String wing, Integer floor, RoomStatus status,
                                               RoomType roomType, Pageable pageable) {
        return searchRoomsForProperties(propertyIds, number, building, wing, floor, status, null, roomType, pageable);
    }

    /**
     * P4-W4-T02: Search rooms strictly within the caller's authorized property IDs, optionally
     * filtered by fine-grained 7-state {@code operationalStatus}.
     */
    @Transactional(readOnly = true)
    public Page<Room> searchRoomsForProperties(Set<Long> propertyIds, String number, String building,
                                               String wing, Integer floor, RoomStatus status,
                                               OperationalRoomStatus operationalStatus,
                                               RoomType roomType, Pageable pageable) {
        if (propertyIds == null || propertyIds.isEmpty()) {
            return Page.empty(pageable);
        }
        return roomRepository.searchRoomsForProperties(
            propertyIds,
            normalizeOptional(number),
            toLowerOrNull(building),
            toLowerOrNull(wing),
            floor,
            status,
            operationalStatus,
            roomType,
            pageable
        );
    }

    private String normalizeOptional(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String normalizeRoomNumber(String number) {
        String normalized = normalizeOptional(number);
        if (normalized == null) {
            throw new BusinessRuleException("Room number is required");
        }
        return normalized;
    }

    private String normalizeCurrency(String currency) {
        String normalized = normalizeOptional(currency);
        return normalized != null ? normalized.toUpperCase(Locale.ROOT) : currency;
    }

    private void validateHierarchyFields(Integer floor, BigDecimal areaSqm) {
        if (floor != null && (floor < -5 || floor > 200)) {
            throw new BusinessRuleException("Floor must be between -5 and 200");
        }
        if (areaSqm != null && (areaSqm.compareTo(BigDecimal.ZERO) <= 0
                || areaSqm.compareTo(new BigDecimal("9999.99")) > 0
                || areaSqm.stripTrailingZeros().scale() > 2)) {
            throw new BusinessRuleException("Room area must be between 0.01 and 9999.99 with at most 2 decimal places");
        }
    }

    private boolean isRoomNumberUniqueViolation(DataIntegrityViolationException ex) {
        Throwable cursor = ex;
        while (cursor != null) {
            String message = cursor.getMessage();
            if (message != null) {
                String lower = message.toLowerCase(Locale.ROOT);
                if (lower.contains("uq_room_property_number")
                        || lower.contains("uq_room_number")
                        || lower.contains("room_number_key")
                        || (lower.contains("unique") && lower.contains("number") && lower.contains("property_id"))
                        || (lower.contains("duplicate key") && lower.contains("number"))) {
                    return true;
                }
            }
            cursor = cursor.getCause();
        }
        return false;
    }

    private String toLowerOrNull(String value) {
        String normalized = normalizeOptional(value);
        return normalized != null ? normalized.toLowerCase(Locale.ROOT) : null;
    }

    /**
     * Get rooms by status with pagination
     */
    @Transactional(readOnly = true)
    public Page<Room> getRoomsByStatus(RoomStatus status, Pageable pageable) {
        return roomRepository.findByStatus(status, pageable);
    }

    /**
     * Get rooms by room type with pagination
     */
    @Transactional(readOnly = true)
    public Page<Room> getRoomsByType(RoomType roomType, Pageable pageable) {
        return roomRepository.findByRoomType(roomType, pageable);
    }

    /**
     * Get user by username for audit trails
     */
    @Transactional(readOnly = true)
    public User getUserByUsername(String username) {
        return userIdentityPort.findByEmail(username)
            .orElseThrow(() -> new NotFoundException("User not found: " + username));
    }
}