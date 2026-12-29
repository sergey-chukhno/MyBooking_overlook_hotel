package com.MyBooking.room.controller;

import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.room.dto.RoomAttributeDto;
import com.MyBooking.room.dto.RoomAttributeRequestDto;
import com.MyBooking.room.service.RoomMerchandisingService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * P4-W4-T03 (V19): REST controller for the chain-wide Attribute-Based Selling (ABS) catalog.
 * Active attributes are publicly readable; {@code includeInactive=true} is restricted to
 * staff/auditor/admin roles, and catalog mutations are strictly {@code SUPER_ADMIN}-only
 * (mirroring chain-wide Loyalty administration).
 */
@RestController
@RequestMapping("/api/room-attributes")
public class RoomAttributeController {

    private final RoomMerchandisingService merchandisingService;
    private final HotelSecurityEvaluator hotelSecurity;

    public RoomAttributeController(
            RoomMerchandisingService merchandisingService,
            HotelSecurityEvaluator hotelSecurity
    ) {
        this.merchandisingService = merchandisingService;
        this.hotelSecurity = hotelSecurity;
    }

    @GetMapping
    @PreAuthorize("permitAll()")
    public ResponseEntity<List<RoomAttributeDto>> listAttributes(
            @RequestParam(defaultValue = "false") boolean includeInactive,
            Authentication authentication
    ) {
        boolean canSeeInactive = includeInactive && authentication != null && (
                hotelSecurity.isSuperAdmin(authentication)
                        || hotelSecurity.isReadOnlyAuditor(authentication)
                        || hotelSecurity.canManagePropertyStaff(authentication)
        );
        return ResponseEntity.ok(merchandisingService.listAttributes(canSeeInactive));
    }

    @PostMapping
    @PreAuthorize("@hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<RoomAttributeDto> createAttribute(
            @Valid @RequestBody RoomAttributeRequestDto request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(merchandisingService.createAttribute(request));
    }

    @PutMapping("/{publicId}")
    @PreAuthorize("@hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<RoomAttributeDto> updateAttribute(
            @PathVariable UUID publicId,
            @Valid @RequestBody RoomAttributeRequestDto request
    ) {
        return ResponseEntity.ok(merchandisingService.updateAttribute(publicId, request));
    }

    @DeleteMapping("/{publicId}")
    @PreAuthorize("@hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<Void> deleteAttribute(@PathVariable UUID publicId) {
        merchandisingService.deleteAttribute(publicId);
        return ResponseEntity.noContent().build();
    }
}
