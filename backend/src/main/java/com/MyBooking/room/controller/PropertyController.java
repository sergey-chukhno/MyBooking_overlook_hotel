package com.MyBooking.room.controller;

import com.MyBooking.room.dto.PropertyAssignmentRequestDto;
import com.MyBooking.room.dto.PropertyRequestDto;
import com.MyBooking.room.dto.PropertyResponseDto;
import com.MyBooking.room.service.PropertyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/properties")
public class PropertyController {

    private final PropertyService propertyService;

    public PropertyController(PropertyService propertyService) {
        this.propertyService = propertyService;
    }

    @GetMapping
    public ResponseEntity<List<PropertyResponseDto>> getActiveProperties() {
        return ResponseEntity.ok(propertyService.getActiveProperties());
    }

    @GetMapping("/all")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.isSuperAdmin(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<List<PropertyResponseDto>> getAllProperties() {
        return ResponseEntity.ok(propertyService.getAllProperties());
    }

    @GetMapping("/{publicId}")
    public ResponseEntity<PropertyResponseDto> getPropertyByPublicId(@PathVariable UUID publicId) {
        return ResponseEntity.ok(propertyService.getPropertyByPublicId(publicId));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<PropertyResponseDto> createProperty(@Valid @RequestBody PropertyRequestDto request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(propertyService.createProperty(request));
    }

    @PutMapping("/{publicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<PropertyResponseDto> updateProperty(
            @PathVariable UUID publicId,
            @Valid @RequestBody PropertyRequestDto request
    ) {
        return ResponseEntity.ok(propertyService.updateProperty(publicId, request));
    }

    @PostMapping("/{publicId}/assignments")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<Void> assignStaffToProperty(
            @PathVariable UUID publicId,
            @Valid @RequestBody PropertyAssignmentRequestDto request
    ) {
        propertyService.assignStaffToProperty(publicId, request.userPublicId(), request.primaryAssignment());
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    @DeleteMapping("/{publicId}/assignments/{userPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<Void> removeStaffFromProperty(
            @PathVariable UUID publicId,
            @PathVariable UUID userPublicId
    ) {
        propertyService.removeStaffFromProperty(publicId, userPublicId);
        return ResponseEntity.noContent().build();
    }
}
