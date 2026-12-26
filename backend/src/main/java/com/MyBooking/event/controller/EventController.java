package com.MyBooking.event.controller;

import com.MyBooking.event.domain.EventType;
import com.MyBooking.event.dto.EventResponseDto;
import com.MyBooking.event.dto.EventSearchCriteriaDto;
import com.MyBooking.event.service.EventService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * IDP-T09 (ADR-0021): Event catalog controller using RFC 9562 UUIDv7 identifiers.
 */
@RestController
@RequestMapping("/api/events")
public class EventController {

    private final EventService eventService;

    public EventController(EventService eventService) {
        this.eventService = eventService;
    }

    @GetMapping
    @PreAuthorize("permitAll()")
    public ResponseEntity<Page<EventResponseDto>> getAllEvents(Pageable pageable) {
        return ResponseEntity.ok(eventService.getAllEventsAsDto(pageable));
    }

    @GetMapping("/{eventPublicId}")
    @PreAuthorize("permitAll()")
    public ResponseEntity<EventResponseDto> getEventByPublicId(@PathVariable UUID eventPublicId) {
        return ResponseEntity.ok(eventService.getEventByPublicIdAsDto(eventPublicId));
    }

    @GetMapping("/search")
    @PreAuthorize("permitAll()")
    public ResponseEntity<Page<EventResponseDto>> searchEvents(
            @ModelAttribute EventSearchCriteriaDto criteria,
            Pageable pageable) {
        return ResponseEntity.ok(eventService.searchEventsAsDto(criteria, pageable));
    }

    @GetMapping("/upcoming")
    @PreAuthorize("permitAll()")
    public ResponseEntity<Page<EventResponseDto>> getUpcomingEvents(Pageable pageable) {
        return ResponseEntity.ok(eventService.getUpcomingEventsAsDto(pageable));
    }

    @GetMapping("/by-type/{eventType}")
    @PreAuthorize("permitAll()")
    public ResponseEntity<Page<EventResponseDto>> getEventsByType(
            @PathVariable EventType eventType,
            Pageable pageable) {
        return ResponseEntity.ok(eventService.getEventsByTypeAsDto(eventType, pageable));
    }

    @GetMapping("/by-installation/{installationPublicId}")
    @PreAuthorize("permitAll()")
    public ResponseEntity<Page<EventResponseDto>> getEventsByInstallation(
            @PathVariable UUID installationPublicId,
            Pageable pageable) {
        return ResponseEntity.ok(eventService.getEventsByInstallationPublicIdAsDto(installationPublicId, pageable));
    }
}
