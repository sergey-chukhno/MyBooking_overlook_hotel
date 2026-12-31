package com.MyBooking.room.service;

import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomPhoto;
import com.MyBooking.room.domain.RoomPhotoType;
import com.MyBooking.room.dto.RoomPhotoCreateRequestDto;
import com.MyBooking.room.dto.RoomPhotoDto;
import com.MyBooking.room.dto.RoomPhotoUpdateRequestDto;
import com.MyBooking.room.repository.RoomPhotoRepository;
import com.MyBooking.room.repository.RoomRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

/**
 * P4-W4-T04 (V20): Domain service managing rich room photo galleries, strict OWASP Safe-URL
 * validation, concurrency-safe single-primary enforcement, fallback promotion on delete or
 * deactivation, atomic 1..N reordering, and N+1-free batched gallery hydration.
 */
@Service
@Transactional
public class RoomPhotoService {

    public static final int MAX_PHOTOS_PER_ROOM = 30;

    private final RoomRepository roomRepository;
    private final RoomPhotoRepository roomPhotoRepository;
    private final MediaUrlValidator mediaUrlValidator;

    public RoomPhotoService(
            RoomRepository roomRepository,
            RoomPhotoRepository roomPhotoRepository,
            MediaUrlValidator mediaUrlValidator
    ) {
        this.roomRepository = roomRepository;
        this.roomPhotoRepository = roomPhotoRepository;
        this.mediaUrlValidator = mediaUrlValidator;
    }

    @Transactional(readOnly = true)
    public List<RoomPhotoDto> listPhotos(Room room, boolean includeInactive) {
        List<RoomPhoto> photos = includeInactive
                ? roomPhotoRepository.findByRoomIdOrderByDisplayOrderAscIdAsc(room.getId())
                : roomPhotoRepository.findByRoomIdAndIsActiveTrueOrderByDisplayOrderAscIdAsc(room.getId());
        UUID roomPublicId = room.getPublicId();
        return photos.stream().map(photo -> RoomPhotoDto.from(photo, roomPublicId)).toList();
    }

    @Transactional(readOnly = true)
    public Map<Long, List<RoomPhotoDto>> getActivePhotosByRoomIds(Map<Long, UUID> roomPublicIdsByRoomId) {
        if (roomPublicIdsByRoomId == null || roomPublicIdsByRoomId.isEmpty()) {
            return Map.of();
        }
        List<Object[]> rows = roomPhotoRepository.findActivePhotosWithRoomIdInOrdered(roomPublicIdsByRoomId.keySet());
        if (rows.isEmpty()) {
            return Map.of();
        }
        Map<Long, List<RoomPhotoDto>> grouped = new HashMap<>();
        for (Object[] row : rows) {
            RoomPhoto photo = (RoomPhoto) row[0];
            Long roomId = (Long) row[1];
            UUID roomPublicId = roomPublicIdsByRoomId.get(roomId);
            grouped.computeIfAbsent(roomId, ignored -> new ArrayList<>())
                    .add(RoomPhotoDto.from(photo, roomPublicId));
        }
        return grouped;
    }

    public RoomPhotoDto addPhoto(Room room, RoomPhotoCreateRequestDto request) {
        Room lockedRoom = lockRoom(room.getId());

        long currentCount = roomPhotoRepository.countByRoomId(lockedRoom.getId());
        if (currentCount >= MAX_PHOTOS_PER_ROOM) {
            throw new BusinessRuleException("A room cannot have more than " + MAX_PHOTOS_PER_ROOM + " photos");
        }

        RoomPhotoType photoType = RoomPhotoType.parseOrThrow(request.getPhotoType());
        String normalizedUrl = mediaUrlValidator.validateAndNormalize(request.getPhotoUrl(), photoType);
        boolean isActive = request.getIsActive() == null || request.getIsActive();
        boolean requestedPrimary = Boolean.TRUE.equals(request.getIsPrimary());

        if (requestedPrimary && !isActive) {
            throw new BusinessRuleException("An inactive photo cannot be marked as primary");
        }

        boolean finalPrimary = requestedPrimary
                || (isActive && roomPhotoRepository.findByRoomAndIsPrimaryTrueAndIsActiveTrue(lockedRoom).isEmpty());

        if (finalPrimary) {
            clearExistingPrimaries(lockedRoom.getId(), null);
        }

        Integer nextOrder = roomPhotoRepository.findNextDisplayOrderForRoom(lockedRoom);
        if (nextOrder == null || nextOrder < 1) {
            nextOrder = 1;
        }

        RoomPhoto photo = new RoomPhoto(normalizedUrl, lockedRoom, nextOrder, normalizeCaption(request.getCaption()));
        photo.setPhotoType(photoType.name());
        photo.setIsPrimary(finalPrimary);
        photo.setIsActive(isActive);
        photo.setFileName(extractFileName(normalizedUrl));

        RoomPhoto saved = roomPhotoRepository.saveAndFlush(photo);
        return RoomPhotoDto.from(saved, lockedRoom.getPublicId());
    }

    public RoomPhotoDto updatePhoto(Room room, UUID photoPublicId, RoomPhotoUpdateRequestDto request) {
        Room lockedRoom = lockRoom(room.getId());
        RoomPhoto photo = roomPhotoRepository.findByPublicIdAndRoomId(photoPublicId, lockedRoom.getId())
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);

        RoomPhotoType effectiveType = request.getPhotoType() != null
                ? RoomPhotoType.parseOrThrow(request.getPhotoType())
                : RoomPhotoType.parseOrThrow(photo.getPhotoType());

        String effectiveUrl = request.getPhotoUrl() != null
                ? mediaUrlValidator.validateAndNormalize(request.getPhotoUrl(), effectiveType)
                : mediaUrlValidator.validateAndNormalize(photo.getPhotoUrl(), effectiveType);

        photo.setPhotoType(effectiveType.name());
        photo.setPhotoUrl(effectiveUrl);
        if (request.getPhotoUrl() != null) {
            photo.setFileName(extractFileName(effectiveUrl));
        }
        if (request.getCaption() != null) {
            photo.setCaption(normalizeCaption(request.getCaption()));
        }

        boolean wasPrimary = photo.isPrimaryPhoto();
        boolean wasActive = photo.isActivePhoto();
        boolean newActive = request.getIsActive() != null ? request.getIsActive() : wasActive;
        boolean newPrimary = request.getIsPrimary() != null ? request.getIsPrimary() : wasPrimary;

        if (Boolean.TRUE.equals(request.getIsPrimary()) && !newActive) {
            throw new BusinessRuleException("An inactive photo cannot be marked as primary");
        }
        if (!newActive) {
            newPrimary = false;
        }

        if (newPrimary) {
            clearExistingPrimaries(lockedRoom.getId(), photo.getId());
        }

        photo.setIsActive(newActive);
        photo.setIsPrimary(newPrimary);
        RoomPhoto saved = roomPhotoRepository.saveAndFlush(photo);

        // If the active primary photo was unset or deactivated, promote another active photo.
        // If an inactive photo was reactivated when no active primary exists, ensure an active primary exists.
        if (wasPrimary && !newPrimary) {
            promoteFirstActivePhotoIfNone(lockedRoom.getId(), photo.getId(), saved);
        } else if (!wasActive && newActive && !newPrimary) {
            promoteFirstActivePhotoIfNone(lockedRoom.getId(), null, saved);
        }

        return RoomPhotoDto.from(saved, lockedRoom.getPublicId());
    }

    public List<RoomPhotoDto> reorderPhotos(Room room, List<UUID> orderedPhotoPublicIds) {
        Room lockedRoom = lockRoom(room.getId());
        if (orderedPhotoPublicIds == null || orderedPhotoPublicIds.isEmpty()) {
            throw new BusinessRuleException("Ordered photo ID list must not be empty");
        }

        Set<UUID> uniqueIds = new HashSet<>(orderedPhotoPublicIds);
        if (uniqueIds.size() != orderedPhotoPublicIds.size()) {
            throw new BusinessRuleException("Ordered photo ID list must not contain duplicate IDs");
        }

        List<RoomPhoto> existing = roomPhotoRepository.findByRoomIdOrderByDisplayOrderAscIdAsc(lockedRoom.getId());
        Map<UUID, RoomPhoto> byPublicId = existing.stream()
                .collect(Collectors.toMap(RoomPhoto::getPublicId, p -> p));

        for (UUID requestedId : orderedPhotoPublicIds) {
            if (!byPublicId.containsKey(requestedId)) {
                throw HotelSecurityEvaluator.resourceNotFound();
            }
        }
        if (orderedPhotoPublicIds.size() != existing.size()) {
            throw new BusinessRuleException("Reorder list must include all photos belonging to this room");
        }

        List<RoomPhoto> reordered = new ArrayList<>(orderedPhotoPublicIds.size());
        for (int i = 0; i < orderedPhotoPublicIds.size(); i++) {
            RoomPhoto item = byPublicId.get(orderedPhotoPublicIds.get(i));
            item.setDisplayOrder(i + 1);
            reordered.add(item);
        }

        UUID roomPublicId = lockedRoom.getPublicId();
        return roomPhotoRepository.saveAllAndFlush(reordered).stream()
                .map(item -> RoomPhotoDto.from(item, roomPublicId))
                .toList();
    }

    public void deletePhoto(Room room, UUID photoPublicId) {
        Room lockedRoom = lockRoom(room.getId());
        RoomPhoto photo = roomPhotoRepository.findByPublicIdAndRoomId(photoPublicId, lockedRoom.getId())
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);

        boolean wasPrimary = photo.isPrimaryPhoto();
        roomPhotoRepository.delete(photo);
        roomPhotoRepository.flush();

        List<RoomPhoto> remaining = roomPhotoRepository.findByRoomIdOrderByDisplayOrderAscIdAsc(lockedRoom.getId());
        List<RoomPhoto> modified = new ArrayList<>();
        boolean promoted = false;
        for (int i = 0; i < remaining.size(); i++) {
            RoomPhoto item = remaining.get(i);
            boolean changed = false;
            int desiredOrder = i + 1;
            if (!Objects.equals(item.getDisplayOrder(), desiredOrder)) {
                item.setDisplayOrder(desiredOrder);
                changed = true;
            }
            if (wasPrimary && !promoted && item.isActivePhoto()) {
                item.setIsPrimary(true);
                promoted = true;
                changed = true;
            }
            if (changed) {
                modified.add(item);
            }
        }
        if (!modified.isEmpty()) {
            roomPhotoRepository.saveAllAndFlush(modified);
        }
    }

    private Room lockRoom(Long roomId) {
        return roomRepository.findByIdForUpdate(roomId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    private void clearExistingPrimaries(Long roomId, Long excludedPhotoId) {
        List<RoomPhoto> primaries = roomPhotoRepository.findAllByRoomIdAndIsPrimaryTrue(roomId);
        List<RoomPhoto> toClear = primaries.stream()
                .filter(p -> excludedPhotoId == null || !excludedPhotoId.equals(p.getId()))
                .peek(p -> p.setIsPrimary(false))
                .toList();
        if (!toClear.isEmpty()) {
            roomPhotoRepository.saveAllAndFlush(toClear);
        }
    }

    private void promoteFirstActivePhotoIfNone(Long roomId, Long demotedPhotoId, RoomPhoto currentSaved) {
        List<RoomPhoto> activePhotos = roomPhotoRepository.findByRoomIdAndIsActiveTrueOrderByDisplayOrderAscIdAsc(roomId);
        if (activePhotos.isEmpty() || activePhotos.stream().anyMatch(RoomPhoto::isPrimaryPhoto)) {
            return;
        }
        RoomPhoto candidate = demotedPhotoId != null
                ? activePhotos.stream()
                        .filter(p -> !Objects.equals(p.getId(), demotedPhotoId))
                        .findFirst()
                        .orElse(activePhotos.get(0))
                : activePhotos.get(0);
        candidate.setIsPrimary(true);
        roomPhotoRepository.saveAndFlush(candidate);
        if (currentSaved != null && Objects.equals(candidate.getId(), currentSaved.getId())) {
            currentSaved.setIsPrimary(true);
        }
    }

    private String normalizeCaption(String raw) {
        if (raw == null) {
            return null;
        }
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch <= 0x1F || ch == 0x7F) {
                throw new BusinessRuleException("Caption must not contain control characters");
            }
        }
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String extractFileName(String normalizedUrl) {
        int slashIdx = normalizedUrl.lastIndexOf('/');
        if (slashIdx < 0 || slashIdx == normalizedUrl.length() - 1) {
            return null;
        }
        String name = normalizedUrl.substring(slashIdx + 1);
        return name.length() > 100 ? name.substring(0, 100) : name;
    }
}
