package com.MyBooking.announcement.controller;

import com.MyBooking.announcement.dto.AnnouncementCreateRequestDto;
import com.MyBooking.announcement.dto.AnnouncementReplyRequestDto;
import com.MyBooking.announcement.dto.AnnouncementReplyResponseDto;
import com.MyBooking.announcement.dto.AnnouncementResponseDto;
import com.MyBooking.announcement.dto.AnnouncementUpdateRequestDto;
import com.MyBooking.announcement.service.AnnouncementService;
import com.MyBooking.common.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * IDP-T09 (ADR-0021 / T-06 / T-07 / T-08):
 * Staff announcement controller using RFC 9562 UUIDv7 identifiers, active-employee
 * & single-property guards, and department-scoped ABAC returning uniform anti-oracle 404.
 */
@RestController
@RequestMapping("/api/announcements")
public class AnnouncementController {

    @Autowired
    private AnnouncementService announcementService;

    @PostMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<AnnouncementResponseDto> createAnnouncement(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody AnnouncementCreateRequestDto request) {
        AnnouncementResponseDto created = announcementService.createAnnouncementAsDto(principal.getId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN') or (@hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication))")
    public ResponseEntity<Page<AnnouncementResponseDto>> getVisibleAnnouncements(
            @AuthenticationPrincipal UserPrincipal principal,
            Pageable pageable) {
        return ResponseEntity.ok(announcementService.getVisibleAnnouncementsForUserAsDto(principal.getId(), pageable));
    }

    @GetMapping("/{announcementPublicId}")
    @PreAuthorize("hasRole('ADMIN') or (@hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication))")
    public ResponseEntity<AnnouncementResponseDto> getAnnouncementByPublicId(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID announcementPublicId) {
        return ResponseEntity.ok(announcementService.getAnnouncementByPublicIdForUserAsDto(announcementPublicId, principal.getId()));
    }

    @PutMapping("/{announcementPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<AnnouncementResponseDto> updateAnnouncement(
            @PathVariable UUID announcementPublicId,
            @Valid @RequestBody AnnouncementUpdateRequestDto request) {
        return ResponseEntity.ok(announcementService.updateAnnouncementByPublicIdAsDto(announcementPublicId, request));
    }

    @PatchMapping("/{announcementPublicId}/archive")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
    public ResponseEntity<AnnouncementResponseDto> archiveAnnouncement(@PathVariable UUID announcementPublicId) {
        return ResponseEntity.ok(announcementService.archiveAnnouncementByPublicIdAsDto(announcementPublicId));
    }

    @PostMapping("/{announcementPublicId}/replies")
    @PreAuthorize("hasRole('ADMIN') or (@hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication))")
    public ResponseEntity<AnnouncementReplyResponseDto> addReply(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID announcementPublicId,
            @Valid @RequestBody AnnouncementReplyRequestDto request) {
        AnnouncementReplyResponseDto reply = announcementService.addReplyByPublicIdAsDto(
            announcementPublicId, principal.getId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(reply);
    }

    @GetMapping("/{announcementPublicId}/replies")
    @PreAuthorize("hasRole('ADMIN') or (@hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication))")
    public ResponseEntity<List<AnnouncementReplyResponseDto>> getReplies(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID announcementPublicId) {
        return ResponseEntity.ok(announcementService.getRepliesByPublicIdAsDto(announcementPublicId, principal.getId()));
    }
}
