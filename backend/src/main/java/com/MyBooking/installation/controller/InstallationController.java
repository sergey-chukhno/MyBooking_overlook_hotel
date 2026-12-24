package com.MyBooking.installation.controller;

import com.MyBooking.installation.dto.InstallationResponseDto;
import com.MyBooking.installation.service.InstallationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * IDP-T08 (ADR-0021):
 * REST Controller for hotel installations using RFC 9562 UUIDv7 {@code publicId}.
 */
@RestController
@RequestMapping("/api/installations")
public class InstallationController {

    @Autowired
    private InstallationService installationService;

    @GetMapping
    @PreAuthorize("hasAnyRole('CLIENT', 'ADMIN', 'SUPER_ADMIN', 'PROPERTY_MANAGER', 'EVENT_COORDINATOR', 'REVENUE_MANAGER', 'AUDITOR')")
    public ResponseEntity<List<InstallationResponseDto>> getAllInstallations() {
        List<InstallationResponseDto> responseDtos = installationService.getAllInstallationsForApi();
        return ResponseEntity.ok(responseDtos);
    }

    @GetMapping("/{installationPublicId}")
    @PreAuthorize("hasAnyRole('CLIENT', 'ADMIN', 'SUPER_ADMIN', 'PROPERTY_MANAGER', 'EVENT_COORDINATOR', 'REVENUE_MANAGER', 'AUDITOR')")
    public ResponseEntity<InstallationResponseDto> getInstallationByPublicId(@PathVariable UUID installationPublicId) {
        InstallationResponseDto responseDto = installationService.getInstallationByPublicIdForApi(installationPublicId);
        return ResponseEntity.ok(responseDto);
    }
}
