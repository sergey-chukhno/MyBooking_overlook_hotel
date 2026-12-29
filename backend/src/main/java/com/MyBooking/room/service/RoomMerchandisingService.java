package com.MyBooking.room.service;

import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.ConflictException;
import com.MyBooking.common.port.ReservationLookupPort;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.room.domain.*;
import com.MyBooking.room.dto.*;
import com.MyBooking.room.repository.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * P4-W4-T03 (V19): Domain service for Attribute-Based Selling (ABS) attributes,
 * physical connecting rooms (canonical symmetric undirected graph), and
 * Virtual Suites with atomic constituent-room availability interlock.
 */
@Service
@Transactional
public class RoomMerchandisingService {

    private static final int MAX_ATTRIBUTE_FILTER_CODES = 20;

    private final RoomAttributeRepository attributeRepository;
    private final RoomAttributeAssignmentRepository assignmentRepository;
    private final RoomConnectionRepository connectionRepository;
    private final VirtualSuiteRepository virtualSuiteRepository;
    private final VirtualSuiteComponentRepository virtualSuiteComponentRepository;
    private final RoomRepository roomRepository;
    private final PropertyRepository propertyRepository;
    private final ReservationLookupPort reservationLookupPort;

    public RoomMerchandisingService(
            RoomAttributeRepository attributeRepository,
            RoomAttributeAssignmentRepository assignmentRepository,
            RoomConnectionRepository connectionRepository,
            VirtualSuiteRepository virtualSuiteRepository,
            VirtualSuiteComponentRepository virtualSuiteComponentRepository,
            RoomRepository roomRepository,
            PropertyRepository propertyRepository,
            ReservationLookupPort reservationLookupPort
    ) {
        this.attributeRepository = attributeRepository;
        this.assignmentRepository = assignmentRepository;
        this.connectionRepository = connectionRepository;
        this.virtualSuiteRepository = virtualSuiteRepository;
        this.virtualSuiteComponentRepository = virtualSuiteComponentRepository;
        this.roomRepository = roomRepository;
        this.propertyRepository = propertyRepository;
        this.reservationLookupPort = reservationLookupPort;
    }

    // ========== ABS ATTRIBUTE CATALOG ==========

    @Transactional(readOnly = true)
    public List<RoomAttributeDto> listAttributes(boolean includeInactive) {
        List<RoomAttribute> attrs = includeInactive
                ? attributeRepository.findAllByOrderByCategoryAscNameAsc()
                : attributeRepository.findByActiveTrueOrderByCategoryAscNameAsc();
        return attrs.stream().map(RoomAttributeDto::from).toList();
    }

    public RoomAttributeDto createAttribute(RoomAttributeRequestDto req) {
        String code = normalizeCode(req.getCode());
        if (attributeRepository.existsByCodeIgnoreCase(code)) {
            throw new ConflictException("Room attribute code already exists: " + code);
        }
        RoomAttribute attr = new RoomAttribute(
                code,
                req.getName().trim(),
                req.getCategory(),
                req.getSupplementPrice() != null ? req.getSupplementPrice() : BigDecimal.ZERO,
                normalizeCurrency(req.getCurrency()),
                normalizeOptional(req.getIconKey()),
                req.getActive() == null || req.getActive()
        );
        try {
            return RoomAttributeDto.from(attributeRepository.save(attr));
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("Room attribute code already exists: " + code, ex);
        }
    }

    public RoomAttributeDto updateAttribute(UUID publicId, RoomAttributeRequestDto req) {
        RoomAttribute existing = attributeRepository.findByPublicId(publicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        String code = normalizeCode(req.getCode());
        if (!existing.getCode().equalsIgnoreCase(code) && attributeRepository.existsByCodeIgnoreCase(code)) {
            throw new ConflictException("Room attribute code already exists: " + code);
        }
        existing.setCode(code);
        existing.setName(req.getName().trim());
        existing.setCategory(req.getCategory());
        existing.setSupplementPrice(req.getSupplementPrice() != null ? req.getSupplementPrice() : BigDecimal.ZERO);
        existing.setCurrency(normalizeCurrency(req.getCurrency()));
        existing.setIconKey(normalizeOptional(req.getIconKey()));
        if (req.getActive() != null) {
            existing.setActive(req.getActive());
        }
        try {
            return RoomAttributeDto.from(attributeRepository.save(existing));
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("Room attribute code already exists: " + code, ex);
        }
    }

    public void deleteAttribute(UUID publicId) {
        RoomAttribute existing = attributeRepository.findByPublicId(publicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        assignmentRepository.deleteByAttributeId(existing.getId());
        attributeRepository.deleteById(existing.getId());
    }

    // ========== ROOM ATTRIBUTE ASSIGNMENTS & AND-FILTER ==========

    @Transactional(readOnly = true)
    public List<RoomAttributeSummaryDto> getAttributesForRoom(UUID roomPublicId) {
        Room room = roomRepository.findByPublicId(roomPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return getAttributeSummariesByRoomIds(List.of(room.getId())).getOrDefault(room.getId(), List.of());
    }

    @Transactional(readOnly = true)
    public Map<Long, List<RoomAttributeSummaryDto>> getAttributeSummariesByRoomIds(Collection<Long> roomIds) {
        if (roomIds == null || roomIds.isEmpty()) {
            return Map.of();
        }
        List<RoomAttributeAssignment> assignments = assignmentRepository.findByIdRoomIdIn(roomIds);
        if (assignments.isEmpty()) {
            return Map.of();
        }
        Set<Long> attrIds = assignments.stream()
                .map(RoomAttributeAssignment::getAttributeId)
                .collect(Collectors.toSet());
        Map<Long, RoomAttribute> attrById = attributeRepository.findAllById(attrIds).stream()
                .filter(RoomAttribute::isActive)
                .collect(Collectors.toMap(RoomAttribute::getId, Function.identity()));

        Map<Long, List<RoomAttributeSummaryDto>> result = new HashMap<>();
        for (RoomAttributeAssignment assignment : assignments) {
            RoomAttribute attr = attrById.get(assignment.getAttributeId());
            if (attr == null) continue;
            result.computeIfAbsent(assignment.getRoomId(), ignored -> new ArrayList<>())
                    .add(RoomAttributeSummaryDto.from(attr));
        }
        for (List<RoomAttributeSummaryDto> list : result.values()) {
            list.sort(Comparator.comparing(RoomAttributeSummaryDto::category).thenComparing(RoomAttributeSummaryDto::name));
        }
        return result;
    }

    public List<RoomAttributeSummaryDto> replaceAttributesForRoom(Room room, List<String> rawCodes) {
        List<String> codes = normalizeFilterCodes(rawCodes);
        List<RoomAttribute> targetAttrs = List.of();
        if (!codes.isEmpty()) {
            List<RoomAttribute> found = attributeRepository.findByUpperCodeIn(codes);
            Map<String, RoomAttribute> byCode = found.stream()
                    .filter(RoomAttribute::isActive)
                    .collect(Collectors.toMap(a -> a.getCode().toUpperCase(Locale.ROOT), Function.identity()));
            for (String code : codes) {
                if (!byCode.containsKey(code)) {
                    throw new BusinessRuleException("Unknown or inactive room attribute code: " + code);
                }
            }
            targetAttrs = codes.stream().map(byCode::get).toList();
        }

        assignmentRepository.deleteByRoomId(room.getId());
        for (RoomAttribute attr : targetAttrs) {
            assignmentRepository.save(new RoomAttributeAssignment(room.getId(), attr.getId()));
        }
        return targetAttrs.stream()
                .sorted(Comparator.comparing(RoomAttribute::getCategory).thenComparing(RoomAttribute::getName))
                .map(RoomAttributeSummaryDto::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<Long> resolveRoomIdsMatchingAllAttributeCodes(List<String> rawCodes) {
        List<String> codes = normalizeFilterCodes(rawCodes);
        if (codes.isEmpty()) {
            return null; // Signals no attribute filter requested
        }
        if (codes.size() > MAX_ATTRIBUTE_FILTER_CODES) {
            throw new BusinessRuleException("Cannot filter by more than " + MAX_ATTRIBUTE_FILTER_CODES + " attributes at once");
        }
        return assignmentRepository.findRoomIdsMatchingAllActiveAttributeCodes(codes, codes.size());
    }

    // ========== PHYSICAL CONNECTING ROOMS ==========

    @Transactional(readOnly = true)
    public List<RoomConnectionDto> getConnectionsForRoom(UUID roomPublicId) {
        Room source = roomRepository.findByPublicId(roomPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        List<RoomConnection> links = connectionRepository.findByRoomId(source.getId());
        if (links.isEmpty()) {
            return List.of();
        }
        Set<Long> targetIds = links.stream()
                .map(c -> c.getOtherRoomId(source.getId()))
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, Room> targetById = roomRepository.findAllById(targetIds).stream()
                .collect(Collectors.toMap(Room::getId, Function.identity()));

        return links.stream()
                .map(c -> {
                    Room target = targetById.get(c.getOtherRoomId(source.getId()));
                    return target != null ? RoomConnectionDto.from(target, c.getConnectionType()) : null;
                })
                .filter(Objects::nonNull)
                .sorted(Comparator.comparing(RoomConnectionDto::targetRoomNumber))
                .toList();
    }

    public RoomConnectionDto createConnection(Room source, Room target, RoomConnectionType connectionType) {
        if (source.getId().equals(target.getId())) {
            throw new BusinessRuleException("A room cannot be connected to itself");
        }
        if (!source.getPropertyId().equals(target.getPropertyId())) {
            throw new BusinessRuleException("Connected rooms must belong to the same property");
        }
        long a = Math.min(source.getId(), target.getId());
        long b = Math.max(source.getId(), target.getId());
        roomRepository.findAllByIdsForUpdateOrdered(List.of(a, b));
        if (connectionRepository.existsByRoomAIdAndRoomBId(a, b)) {
            throw new ConflictException("Rooms " + source.getNumber() + " and " + target.getNumber() + " are already connected");
        }
        RoomConnectionType resolvedType = connectionType != null ? connectionType : RoomConnectionType.INTERIOR_DOOR;
        RoomConnection connection = new RoomConnection(source.getPropertyId(), a, b, resolvedType);
        try {
            connectionRepository.save(connection);
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("Room connection already exists", ex);
        }
        return RoomConnectionDto.from(target, resolvedType);
    }

    public void deleteConnection(Room source, Room target) {
        if (source.getId().equals(target.getId())) {
            throw HotelSecurityEvaluator.resourceNotFound();
        }
        long a = Math.min(source.getId(), target.getId());
        long b = Math.max(source.getId(), target.getId());
        roomRepository.findAllByIdsForUpdateOrdered(List.of(a, b));
        RoomConnection existing = connectionRepository.findByRoomAIdAndRoomBId(a, b)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);

        // Guard active Virtual Suites against graph disconnection
        List<VirtualSuite> activeSuites = virtualSuiteRepository
                .findByPropertyIdAndActiveTrueOrderByCodeAsc(source.getPropertyId());
        if (!activeSuites.isEmpty()) {
            List<RoomConnection> remaining = connectionRepository.findByPropertyId(source.getPropertyId()).stream()
                    .filter(c -> !c.getId().equals(existing.getId()))
                    .toList();
            List<Long> suiteIds = activeSuites.stream().map(VirtualSuite::getId).toList();
            Map<Long, Set<Long>> componentsBySuite = new HashMap<>();
            for (VirtualSuiteComponent comp : virtualSuiteComponentRepository.findByIdVirtualSuiteIdIn(suiteIds)) {
                componentsBySuite.computeIfAbsent(comp.getVirtualSuiteId(), ignored -> new HashSet<>())
                        .add(comp.getRoomId());
            }
            for (VirtualSuite suite : activeSuites) {
                Set<Long> comps = componentsBySuite.getOrDefault(suite.getId(), Set.of());
                if (comps.contains(a) && comps.contains(b) && !isConnectedGraph(comps, remaining)) {
                    throw new ConflictException(
                            "Cannot remove connection required by active virtual suite: " + suite.getCode()
                    );
                }
            }
        }

        connectionRepository.delete(existing);
    }

    // ========== VIRTUAL SUITES & INTERLOCK ==========

    @Transactional(readOnly = true)
    public List<VirtualSuiteDto> listVirtualSuites(
            Long propertyId,
            LocalDate checkIn,
            LocalDate checkOut,
            Integer minCapacity,
            boolean includeInactive
    ) {
        validateOptionalDatePair(checkIn, checkOut);
        List<VirtualSuite> suites;
        if (propertyId != null) {
            suites = includeInactive
                    ? virtualSuiteRepository.findByPropertyIdOrderByCodeAsc(propertyId)
                    : virtualSuiteRepository.findByPropertyIdAndActiveTrueOrderByCodeAsc(propertyId);
        } else {
            suites = includeInactive
                    ? virtualSuiteRepository.findAllByOrderByPropertyIdAscCodeAsc()
                    : virtualSuiteRepository.findByActiveTrueOrderByPropertyIdAscCodeAsc();
        }
        if (minCapacity != null) {
            suites = suites.stream().filter(s -> s.getCapacity() != null && s.getCapacity() >= minCapacity).toList();
        }
        return mapVirtualSuites(suites, checkIn, checkOut);
    }

    @Transactional(readOnly = true)
    public VirtualSuiteDto getVirtualSuite(UUID publicId, LocalDate checkIn, LocalDate checkOut) {
        validateOptionalDatePair(checkIn, checkOut);
        VirtualSuite suite = virtualSuiteRepository.findByPublicId(publicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return mapVirtualSuites(List.of(suite), checkIn, checkOut).getFirst();
    }

    @Transactional(readOnly = true)
    public VirtualSuite getVirtualSuiteEntity(UUID publicId) {
        return virtualSuiteRepository.findByPublicId(publicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    @Transactional(readOnly = true)
    public List<VirtualSuiteSummaryDto> getActiveVirtualSuitesContainingRoom(UUID roomPublicId) {
        Room room = roomRepository.findByPublicId(roomPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        List<Long> suiteIds = virtualSuiteComponentRepository.findByIdRoomId(room.getId()).stream()
                .map(VirtualSuiteComponent::getVirtualSuiteId)
                .toList();
        if (suiteIds.isEmpty()) {
            return List.of();
        }
        return virtualSuiteRepository.findAllById(suiteIds).stream()
                .filter(VirtualSuite::isActive)
                .sorted(Comparator.comparing(VirtualSuite::getCode))
                .map(VirtualSuiteSummaryDto::from)
                .toList();
    }

    public VirtualSuiteDto createVirtualSuite(Long targetPropertyId, VirtualSuiteRequestDto req) {
        String code = normalizeCode(req.getCode());
        if (virtualSuiteRepository.existsByPropertyIdAndCodeIgnoreCase(targetPropertyId, code)) {
            throw new ConflictException("Virtual suite code already exists in this property: " + code);
        }
        List<Room> componentRooms = resolveAndValidateComponentRooms(targetPropertyId, req.getComponentRoomPublicIds());

        VirtualSuite suite = new VirtualSuite();
        suite.setPropertyId(targetPropertyId);
        suite.setCode(code);
        suite.setName(req.getName().trim());
        suite.setDescription(normalizeOptional(req.getDescription()));
        suite.setPrice(req.getPrice());
        suite.setCurrency(normalizeCurrency(req.getCurrency()));
        suite.setCapacity(req.getCapacity());
        suite.setActive(req.getActive() == null || req.getActive());

        VirtualSuite saved;
        try {
            saved = virtualSuiteRepository.save(suite);
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("Virtual suite code already exists in this property: " + code, ex);
        }
        for (Room room : componentRooms) {
            virtualSuiteComponentRepository.save(new VirtualSuiteComponent(saved.getId(), room.getId()));
        }
        return mapVirtualSuites(List.of(saved), null, null).getFirst();
    }

    public VirtualSuiteDto updateVirtualSuite(UUID publicId, VirtualSuiteRequestDto req) {
        VirtualSuite existing = virtualSuiteRepository.findByPublicId(publicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        String code = normalizeCode(req.getCode());
        if (!existing.getCode().equalsIgnoreCase(code)
                && virtualSuiteRepository.existsByPropertyIdAndCodeIgnoreCase(existing.getPropertyId(), code)) {
            throw new ConflictException("Virtual suite code already exists in this property: " + code);
        }
        List<Room> componentRooms = resolveAndValidateComponentRooms(existing.getPropertyId(), req.getComponentRoomPublicIds());

        existing.setCode(code);
        existing.setName(req.getName().trim());
        existing.setDescription(normalizeOptional(req.getDescription()));
        existing.setPrice(req.getPrice());
        existing.setCurrency(normalizeCurrency(req.getCurrency()));
        existing.setCapacity(req.getCapacity());
        if (req.getActive() != null) {
            existing.setActive(req.getActive());
        }

        VirtualSuite saved;
        try {
            saved = virtualSuiteRepository.saveAndFlush(existing);
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("Virtual suite code already exists in this property: " + code, ex);
        }
        virtualSuiteComponentRepository.deleteByVirtualSuiteId(saved.getId());
        for (Room room : componentRooms) {
            virtualSuiteComponentRepository.save(new VirtualSuiteComponent(saved.getId(), room.getId()));
        }
        return mapVirtualSuites(List.of(saved), null, null).getFirst();
    }

    public void deleteVirtualSuite(UUID publicId) {
        VirtualSuite existing = virtualSuiteRepository.findByPublicId(publicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        virtualSuiteComponentRepository.deleteByVirtualSuiteId(existing.getId());
        virtualSuiteRepository.deleteById(existing.getId());
    }

    // ========== GRAPH & AVAILABILITY HELPERS ==========

    /**
     * Checks via BFS whether {@code roomIds} form a single connected component over {@code connections}.
     */
    public static boolean isConnectedGraph(Set<Long> roomIds, Collection<RoomConnection> connections) {
        if (roomIds == null || roomIds.size() < 2) {
            return roomIds != null && !roomIds.isEmpty();
        }
        Map<Long, Set<Long>> adjacency = new HashMap<>();
        for (Long id : roomIds) {
            adjacency.put(id, new HashSet<>());
        }
        for (RoomConnection c : connections) {
            if (roomIds.contains(c.getRoomAId()) && roomIds.contains(c.getRoomBId())) {
                adjacency.get(c.getRoomAId()).add(c.getRoomBId());
                adjacency.get(c.getRoomBId()).add(c.getRoomAId());
            }
        }
        Set<Long> visited = new HashSet<>();
        Deque<Long> queue = new ArrayDeque<>();
        Long start = roomIds.iterator().next();
        visited.add(start);
        queue.add(start);
        while (!queue.isEmpty()) {
            Long current = queue.poll();
            for (Long neighbor : adjacency.getOrDefault(current, Set.of())) {
                if (visited.add(neighbor)) {
                    queue.add(neighbor);
                }
            }
        }
        return visited.size() == roomIds.size();
    }

    public static List<String> normalizeFilterCodes(List<String> rawCodes) {
        if (rawCodes == null || rawCodes.isEmpty()) {
            return List.of();
        }
        LinkedHashSet<String> normalized = new LinkedHashSet<>();
        for (String entry : rawCodes) {
            if (entry == null) continue;
            for (String token : entry.split(",")) {
                String trimmed = token.trim().toUpperCase(Locale.ROOT);
                if (!trimmed.isEmpty()) {
                    normalized.add(trimmed);
                }
            }
        }
        return new ArrayList<>(normalized);
    }

    private List<Room> resolveAndValidateComponentRooms(Long targetPropertyId, List<UUID> rawPublicIds) {
        LinkedHashSet<UUID> uniquePublicIds = new LinkedHashSet<>();
        if (rawPublicIds != null) {
            for (UUID id : rawPublicIds) {
                if (id != null) uniquePublicIds.add(id);
            }
        }
        if (uniquePublicIds.size() < 2) {
            throw new BusinessRuleException("A virtual suite must combine at least 2 distinct physical rooms");
        }

        List<Long> roomIds = new ArrayList<>();
        for (UUID roomPublicId : uniquePublicIds) {
            Room found = roomRepository.findByPublicId(roomPublicId)
                    .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
            if (!targetPropertyId.equals(found.getPropertyId())) {
                throw new BusinessRuleException("All virtual suite component rooms must belong to the same property");
            }
            roomIds.add(found.getId());
        }
        // Deterministic ascending ID locking to prevent deadlocks
        List<Room> lockedRooms = roomRepository.findAllByIdsForUpdateOrdered(roomIds);
        if (lockedRooms.size() != roomIds.size()) {
            throw HotelSecurityEvaluator.resourceNotFound();
        }
        Set<Long> roomIdSet = lockedRooms.stream().map(Room::getId).collect(Collectors.toSet());
        List<RoomConnection> propertyConnections = connectionRepository.findByPropertyId(targetPropertyId);
        if (!isConnectedGraph(roomIdSet, propertyConnections)) {
            throw new BusinessRuleException(
                    "Virtual suite component rooms must be connected via physical room connections"
            );
        }
        return lockedRooms;
    }

    private List<VirtualSuiteDto> mapVirtualSuites(
            List<VirtualSuite> suites,
            LocalDate checkIn,
            LocalDate checkOut
    ) {
        if (suites.isEmpty()) {
            return List.of();
        }
        List<Long> suiteIds = suites.stream().map(VirtualSuite::getId).toList();
        Set<Long> propertyIds = suites.stream().map(VirtualSuite::getPropertyId).collect(Collectors.toSet());
        Map<Long, Property> propertyById = propertyRepository.findAllById(propertyIds).stream()
                .collect(Collectors.toMap(Property::getId, Function.identity()));

        List<VirtualSuiteComponent> allComponents = virtualSuiteComponentRepository.findByIdVirtualSuiteIdIn(suiteIds);
        Map<Long, List<Long>> roomIdsBySuite = new HashMap<>();
        Set<Long> allRoomIds = new HashSet<>();
        for (VirtualSuiteComponent c : allComponents) {
            roomIdsBySuite.computeIfAbsent(c.getVirtualSuiteId(), ignored -> new ArrayList<>()).add(c.getRoomId());
            allRoomIds.add(c.getRoomId());
        }
        Map<Long, Room> roomById = allRoomIds.isEmpty()
                ? Map.of()
                : roomRepository.findAllById(allRoomIds).stream()
                        .collect(Collectors.toMap(Room::getId, Function.identity()));

        boolean evaluateDates = checkIn != null && checkOut != null;
        Set<Long> conflictingRoomIds = evaluateDates && !allRoomIds.isEmpty()
                ? reservationLookupPort.findConflictingRoomIds(allRoomIds, checkIn, checkOut)
                : Set.of();

        List<VirtualSuiteDto> results = new ArrayList<>(suites.size());
        for (VirtualSuite suite : suites) {
            List<Room> rooms = roomIdsBySuite.getOrDefault(suite.getId(), List.of()).stream()
                    .map(roomById::get)
                    .filter(Objects::nonNull)
                    .sorted(Comparator.comparing(Room::getNumber))
                    .toList();

            Boolean available = null;
            if (evaluateDates) {
                boolean hasBlockedRoom = rooms.size() < 2
                        || rooms.stream().anyMatch(r -> r.getStatus() == RoomStatus.OUT_OF_SERVICE);
                boolean hasConflict = rooms.stream().anyMatch(r -> conflictingRoomIds.contains(r.getId()));
                available = suite.isActive() && !hasBlockedRoom && !hasConflict;
            }

            List<VirtualSuiteComponentDto> compDtos = rooms.stream()
                    .map(VirtualSuiteComponentDto::from)
                    .toList();
            results.add(VirtualSuiteDto.from(suite, propertyById.get(suite.getPropertyId()), available, compDtos));
        }
        return results;
    }

    private void validateOptionalDatePair(LocalDate checkIn, LocalDate checkOut) {
        if ((checkIn == null) != (checkOut == null)) {
            throw new BusinessRuleException("Both checkIn and checkOut dates must be provided together");
        }
        if (checkIn != null && !checkOut.isAfter(checkIn)) {
            throw new BusinessRuleException("Check-out date must be after check-in date");
        }
    }

    private String normalizeCode(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new BusinessRuleException("Code is required");
        }
        return raw.trim().toUpperCase(Locale.ROOT);
    }

    private String normalizeCurrency(String raw) {
        if (raw == null || raw.trim().length() != 3) {
            throw new BusinessRuleException("Currency must be a 3-letter ISO code");
        }
        return raw.trim().toUpperCase(Locale.ROOT);
    }

    private String normalizeOptional(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
