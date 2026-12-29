package com.MyBooking.room.controller;

import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.common.security.TenantContextResolver;
import com.MyBooking.common.security.UserPrincipal;
import com.MyBooking.room.domain.VirtualSuite;
import com.MyBooking.room.dto.VirtualSuiteDto;
import com.MyBooking.room.dto.VirtualSuiteRequestDto;
import com.MyBooking.room.service.RoomMerchandisingService;
import com.MyBooking.room.service.RoomService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * P4-W4-T03 (V19): REST controller for composite Virtual Suites formed from >= 2
 * connected physical rooms in the same property, with live availability interlock.
 */
@RestController
@RequestMapping("/api/virtual-suites")
public class VirtualSuiteController {

    private final RoomMerchandisingService merchandisingService;
    private final RoomService roomService;
    private final HotelSecurityEvaluator hotelSecurity;
    private final TenantContextResolver tenantContextResolver;

    public VirtualSuiteController(
            RoomMerchandisingService merchandisingService,
            RoomService roomService,
            HotelSecurityEvaluator hotelSecurity,
            TenantContextResolver tenantContextResolver
    ) {
        this.merchandisingService = merchandisingService;
        this.roomService = roomService;
        this.hotelSecurity = hotelSecurity;
        this.tenantContextResolver = tenantContextResolver;
    }

    @GetMapping
    @PreAuthorize("permitAll()")
    public ResponseEntity<List<VirtualSuiteDto>> listVirtualSuites(
            @RequestParam(required = false) UUID propertyPublicId,
            @RequestParam(required = false) LocalDate checkIn,
            @RequestParam(required = false) LocalDate checkOut,
            @RequestParam(required = false) Integer minCapacity,
            @RequestParam(defaultValue = "false") boolean includeInactive,
            Authentication authentication
    ) {
        Long propertyId = propertyPublicId != null
                ? roomService.resolvePropertyIdByPublicId(propertyPublicId)
                : null;
        boolean canSeeInactive = false;
        if (includeInactive && authentication != null) {
            if (hotelSecurity.isSuperAdmin(authentication) || hotelSecurity.isReadOnlyAuditor(authentication)) {
                canSeeInactive = true;
            } else if (hotelSecurity.canManagePropertyStaff(authentication)
                    && propertyId != null
                    && hotelSecurity.hasPropertyAccess(authentication, propertyId)) {
                canSeeInactive = true;
            }
        }
        return ResponseEntity.ok(merchandisingService.listVirtualSuites(
                propertyId, checkIn, checkOut, minCapacity, canSeeInactive
        ));
    }

    @GetMapping("/{publicId}")
    @PreAuthorize("permitAll()")
    public ResponseEntity<VirtualSuiteDto> getVirtualSuite(
            @PathVariable UUID publicId,
            @RequestParam(required = false) LocalDate checkIn,
            @RequestParam(required = false) LocalDate checkOut,
            Authentication authentication
    ) {
        VirtualSuite entity = merchandisingService.getVirtualSuiteEntity(publicId);
        if (!entity.isActive()) {
            boolean canReadInactive = authentication != null && (
                    hotelSecurity.isSuperAdmin(authentication)
                            || hotelSecurity.isReadOnlyAuditor(authentication)
                            || (hotelSecurity.canManagePropertyStaff(authentication)
                            && hotelSecurity.hasPropertyAccess(authentication, entity.getPropertyId()))
            );
            if (!canReadInactive) {
                throw HotelSecurityEvaluator.resourceNotFound();
            }
        }
        return ResponseEntity.ok(merchandisingService.getVirtualSuite(publicId, checkIn, checkOut));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<VirtualSuiteDto> createVirtualSuite(
            @Valid @RequestBody VirtualSuiteRequestDto request,
            Authentication authentication,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        Long targetPropertyId;
        if (request.getPropertyPublicId() != null) {
            targetPropertyId = roomService.resolvePropertyIdByPublicId(request.getPropertyPublicId());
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
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(merchandisingService.createVirtualSuite(targetPropertyId, request));
    }

    @PutMapping("/{publicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<VirtualSuiteDto> updateVirtualSuite(
            @PathVariable UUID publicId,
            @Valid @RequestBody VirtualSuiteRequestDto request,
            Authentication authentication
    ) {
        VirtualSuite existing = merchandisingService.getVirtualSuiteEntity(publicId);
        requirePropertyAccess(authentication, existing.getPropertyId());
        if (request.getPropertyPublicId() != null) {
            Long requestedPropertyId = roomService.resolvePropertyIdByPublicId(request.getPropertyPublicId());
            if (!existing.getPropertyId().equals(requestedPropertyId)) {
                throw new BusinessRuleException("Virtual suite property cannot be changed");
            }
        }
        return ResponseEntity.ok(merchandisingService.updateVirtualSuite(publicId, request));
    }

    @DeleteMapping("/{publicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<Void> deleteVirtualSuite(
            @PathVariable UUID publicId,
            Authentication authentication
    ) {
        VirtualSuite existing = merchandisingService.getVirtualSuiteEntity(publicId);
        requirePropertyAccess(authentication, existing.getPropertyId());
        merchandisingService.deleteVirtualSuite(publicId);
        return ResponseEntity.noContent().build();
    }

    private void requirePropertyAccess(Authentication authentication, Long propertyId) {
        if (!hotelSecurity.hasPropertyAccess(authentication, propertyId)) {
            throw new AccessDeniedException("You do not have access to this property");
        }
    }
}
