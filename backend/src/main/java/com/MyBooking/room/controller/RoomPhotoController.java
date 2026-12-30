package com.MyBooking.room.controller;

import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.dto.RoomPhotoCreateRequestDto;
import com.MyBooking.room.dto.RoomPhotoDto;
import com.MyBooking.room.dto.RoomPhotoReorderRequestDto;
import com.MyBooking.room.dto.RoomPhotoUpdateRequestDto;
import com.MyBooking.room.service.RoomPhotoService;
import com.MyBooking.room.service.RoomService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * P4-W4-T04 (V20): REST controller for rich room media galleries, Safe-URL validation,
 * single-primary management, and atomic 1..N reordering under the allowlisted {@code /api/rooms} prefix.
 */
@RestController
@RequestMapping("/api/rooms/{roomPublicId}/photos")
public class RoomPhotoController {

    private final RoomService roomService;
    private final RoomPhotoService roomPhotoService;
    private final HotelSecurityEvaluator hotelSecurity;

    public RoomPhotoController(
            RoomService roomService,
            RoomPhotoService roomPhotoService,
            HotelSecurityEvaluator hotelSecurity
    ) {
        this.roomService = roomService;
        this.roomPhotoService = roomPhotoService;
        this.hotelSecurity = hotelSecurity;
    }

    @GetMapping
    @PreAuthorize("permitAll()")
    public ResponseEntity<List<RoomPhotoDto>> listPhotos(
            @PathVariable UUID roomPublicId,
            @RequestParam(defaultValue = "false") boolean includeInactive,
            Authentication authentication
    ) {
        Room room = roomService.getRoomByPublicId(roomPublicId);
        boolean canSeeInactive = includeInactive && authentication != null && (
                hotelSecurity.isSuperAdmin(authentication)
                        || hotelSecurity.isReadOnlyAuditor(authentication)
                        || (hotelSecurity.canManagePropertyStaff(authentication)
                        && hotelSecurity.hasPropertyAccess(authentication, room.getPropertyId()))
        );
        return ResponseEntity.ok(roomPhotoService.listPhotos(room, canSeeInactive));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<RoomPhotoDto> addPhoto(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomPhotoCreateRequestDto request,
            Authentication authentication
    ) {
        Room room = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, room.getPropertyId());
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(roomPhotoService.addPhoto(room, request));
    }

    @PutMapping("/{photoPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<RoomPhotoDto> updatePhoto(
            @PathVariable UUID roomPublicId,
            @PathVariable UUID photoPublicId,
            @Valid @RequestBody RoomPhotoUpdateRequestDto request,
            Authentication authentication
    ) {
        Room room = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, room.getPropertyId());
        return ResponseEntity.ok(roomPhotoService.updatePhoto(room, photoPublicId, request));
    }

    @PatchMapping("/reorder")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<List<RoomPhotoDto>> reorderPhotos(
            @PathVariable UUID roomPublicId,
            @Valid @RequestBody RoomPhotoReorderRequestDto request,
            Authentication authentication
    ) {
        Room room = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, room.getPropertyId());
        return ResponseEntity.ok(roomPhotoService.reorderPhotos(room, request.getOrderedPhotoPublicIds()));
    }

    @DeleteMapping("/{photoPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<Void> deletePhoto(
            @PathVariable UUID roomPublicId,
            @PathVariable UUID photoPublicId,
            Authentication authentication
    ) {
        Room room = roomService.getRoomByPublicId(roomPublicId);
        requirePropertyAccess(authentication, room.getPropertyId());
        roomPhotoService.deletePhoto(room, photoPublicId);
        return ResponseEntity.noContent().build();
    }

    private void requirePropertyAccess(Authentication authentication, Long propertyId) {
        if (!hotelSecurity.hasPropertyAccess(authentication, propertyId)) {
            throw new AccessDeniedException("You do not have access to this property");
        }
    }
}
