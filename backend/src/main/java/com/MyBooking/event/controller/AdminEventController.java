package com.MyBooking.event.controller;

import com.MyBooking.event.dto.EventCreateRequestDto;
import com.MyBooking.event.dto.EventResponseDto;
import com.MyBooking.event.dto.EventUpdateRequestDto;
import com.MyBooking.event.service.EventService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * IDP-T09 (ADR-0021): Admin event management controller using RFC 9562 UUIDv7 identifiers.
 */
@RestController
@RequestMapping("/api/admin/events")
public class AdminEventController {

    private final EventService eventService;

    public AdminEventController(EventService eventService) {
        this.eventService = eventService;
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageEvents(authentication)")
    public ResponseEntity<EventResponseDto> createEvent(@Valid @RequestBody EventCreateRequestDto request) {
        EventResponseDto createdEvent = eventService.createEventAsDto(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(createdEvent);
    }

    @PutMapping("/{eventPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageEvents(authentication)")
    public ResponseEntity<EventResponseDto> updateEvent(
            @PathVariable UUID eventPublicId,
            @Valid @RequestBody EventUpdateRequestDto request) {
        return ResponseEntity.ok(eventService.updateEventByPublicIdAsDto(eventPublicId, request));
    }

    @DeleteMapping("/{eventPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageEvents(authentication)")
    public ResponseEntity<Void> deleteEvent(@PathVariable UUID eventPublicId) {
        eventService.deleteEventByPublicId(eventPublicId, "Deleted by admin");
        return ResponseEntity.noContent().build();
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminEvents(authentication)")
    public ResponseEntity<Page<EventResponseDto>> getAllEvents(Pageable pageable) {
        return ResponseEntity.ok(eventService.getAllEventsAsDto(pageable));
    }

    @GetMapping("/{eventPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminEvents(authentication)")
    public ResponseEntity<EventResponseDto> getEventByPublicId(@PathVariable UUID eventPublicId) {
        return ResponseEntity.ok(eventService.getEventByPublicIdAsDto(eventPublicId));
    }

    @GetMapping("/statistics")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminEvents(authentication)")
    public ResponseEntity<Object> getEventStatistics() {
        return ResponseEntity.ok().body("Event statistics endpoint - to be implemented");
    }
}
