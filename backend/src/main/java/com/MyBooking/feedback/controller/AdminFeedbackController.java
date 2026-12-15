package com.MyBooking.feedback.controller;

import com.MyBooking.feedback.dto.FeedbackResponseDto;
import com.MyBooking.feedback.dto.FeedbackSearchCriteriaDto;
import com.MyBooking.feedback.dto.FeedbackStatisticsDto;
import com.MyBooking.feedback.dto.UpdateFeedbackRequestDto;
import com.MyBooking.feedback.service.FeedbackService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * IDP-T08 (ADR-0021):
 * Controller for admin feedback management using RFC 9562 UUIDv7 identifiers.
 */
@RestController
@RequestMapping("/api/admin/feedback")
public class AdminFeedbackController {

    private final FeedbackService feedbackService;

    @Autowired
    public AdminFeedbackController(FeedbackService feedbackService) {
        this.feedbackService = feedbackService;
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> getAllFeedbacks(Pageable pageable) {
        return ResponseEntity.ok(feedbackService.getAllFeedbacksAsDto(pageable));
    }

    @GetMapping("/{feedbackPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<FeedbackResponseDto> getFeedbackByPublicId(@PathVariable UUID feedbackPublicId) {
        return ResponseEntity.ok(feedbackService.getFeedbackByPublicIdAsDto(feedbackPublicId, true));
    }

    @PutMapping("/{feedbackPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication)")
    public ResponseEntity<FeedbackResponseDto> updateFeedback(
            @PathVariable UUID feedbackPublicId,
            @Valid @RequestBody UpdateFeedbackRequestDto request) {
        FeedbackResponseDto response = feedbackService.updateFeedbackByPublicIdAsDto(
            feedbackPublicId, null, request.getRating(), request.getComment(), true);
        return ResponseEntity.ok(response);
    }

    @DeleteMapping("/{feedbackPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication)")
    public ResponseEntity<Void> deleteFeedback(@PathVariable UUID feedbackPublicId) {
        feedbackService.deleteFeedbackByPublicId(feedbackPublicId, null);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/search")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> searchAllFeedbacks(
            @ModelAttribute FeedbackSearchCriteriaDto criteria,
            Pageable pageable) {
        return ResponseEntity.ok(feedbackService.searchFeedbacksAsDto(criteria, pageable, true));
    }

    @GetMapping("/user/{userPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> getFeedbacksByUser(
            @PathVariable UUID userPublicId,
            Pageable pageable) {
        return ResponseEntity.ok(feedbackService.getFeedbacksByUserPublicIdAsDto(userPublicId, pageable));
    }

    @GetMapping("/reservation/{reservationPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> getFeedbacksByReservation(
            @PathVariable UUID reservationPublicId,
            Pageable pageable) {
        return ResponseEntity.ok(feedbackService.getFeedbacksByReservationPublicIdAsDto(
            reservationPublicId, pageable, true));
    }

    @GetMapping("/statistics")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<FeedbackStatisticsDto> getFeedbackStatistics() {
        return ResponseEntity.ok(feedbackService.getFeedbackStatistics());
    }

    @GetMapping("/high-rated")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> getHighRatedFeedbacks(Pageable pageable) {
        return ResponseEntity.ok(feedbackService.getHighRatedFeedbacksAsDto(pageable));
    }

    @GetMapping("/low-rated")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> getLowRatedFeedbacks(Pageable pageable) {
        return ResponseEntity.ok(feedbackService.getLowRatedFeedbacksAsDto(pageable));
    }

    @GetMapping("/with-comments")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> getFeedbacksWithComments(Pageable pageable) {
        return ResponseEntity.ok(feedbackService.getFeedbacksWithCommentsAsDto(pageable));
    }

    @GetMapping("/without-comments")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> getFeedbacksWithoutComments(Pageable pageable) {
        return ResponseEntity.ok(feedbackService.getFeedbacksWithoutCommentsAsDto(pageable));
    }

    @GetMapping("/recent")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManageFeedback(authentication) or @hotelSecurity.isReadOnlyAuditor(authentication)")
    public ResponseEntity<Page<FeedbackResponseDto>> getRecentFeedbacks(
            @RequestParam(defaultValue = "7") int days,
            Pageable pageable) {
        return ResponseEntity.ok(feedbackService.getRecentFeedbacksAsDto(days, pageable));
    }
}
