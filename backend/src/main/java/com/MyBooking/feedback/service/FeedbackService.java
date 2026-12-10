package com.MyBooking.feedback.service;

import com.MyBooking.feedback.domain.Feedback;
import com.MyBooking.feedback.domain.FeedbackReply;
import com.MyBooking.feedback.repository.FeedbackRepository;
import com.MyBooking.feedback.repository.FeedbackReplyRepository;
import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.common.port.UserIdentityPort;
import com.MyBooking.reservation.domain.Reservation;
import com.MyBooking.reservation.domain.ReservationStatus;
import com.MyBooking.common.port.ReservationLookupPort;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.NotFoundException;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

@Service
public class FeedbackService {

    private final FeedbackRepository feedbackRepository;
    private final FeedbackReplyRepository feedbackReplyRepository;
    private final UserIdentityPort userIdentityPort;
    private final ReservationLookupPort reservationLookupPort;

    @Autowired
    public FeedbackService(FeedbackRepository feedbackRepository,
                          FeedbackReplyRepository feedbackReplyRepository,
                          UserIdentityPort userIdentityPort,
                          ReservationLookupPort reservationLookupPort) {
        this.feedbackRepository = feedbackRepository;
        this.feedbackReplyRepository = feedbackReplyRepository;
        this.userIdentityPort = userIdentityPort;
        this.reservationLookupPort = reservationLookupPort;
    }

    // ==================== FEEDBACK MANAGEMENT ====================

    @Transactional
    public Feedback createFeedback(Long userId, Long reservationId, Integer rating, String comment) {
        User user = userIdentityPort.findById(userId)
                .orElseThrow(() -> new NotFoundException("User not found with ID: " + userId));
        
        Reservation reservation = reservationLookupPort.findById(reservationId)
                .orElseThrow(() -> new NotFoundException("Reservation not found with ID: " + reservationId));

        // Validate business rules
        validateFeedbackCreation(user, reservation, rating);

        // Check if feedback already exists for this user and reservation
        if (feedbackRepository.existsByUserAndReservation(user, reservation)) {
            throw new BusinessRuleException("Feedback already exists for this reservation.");
        }

        Feedback feedback = new Feedback(reservation, user, rating, comment);
        return feedbackRepository.save(feedback);
    }

    @Transactional
    public Feedback updateFeedback(Long feedbackId, Long currentUserId, Integer rating, String comment) {
        Feedback feedback = getFeedbackById(feedbackId);
        validateFeedbackOwnership(feedback, currentUserId);

        // Validate rating
        if (rating != null && (rating < 1 || rating > 5)) {
            throw new BusinessRuleException("Rating must be between 1 and 5.");
        }

        if (rating != null) {
            feedback.setRating(rating);
        }
        if (comment != null) {
            feedback.setComment(comment);
        }

        return feedbackRepository.save(feedback);
    }

    @Transactional
    public void deleteFeedback(Long feedbackId, Long currentUserId) {
        Feedback feedback = getFeedbackById(feedbackId);
        validateFeedbackOwnership(feedback, currentUserId);

        // Delete all replies first (cascade should handle this, but being explicit)
        List<FeedbackReply> replies = feedbackReplyRepository.findByFeedback(feedback);
        feedbackReplyRepository.deleteAll(replies);

        feedbackRepository.delete(feedback);
    }

    @Transactional(readOnly = true)
    public Feedback getFeedbackById(Long feedbackId) {
        return feedbackRepository.findById(feedbackId)
                .orElseThrow(() -> new NotFoundException("Feedback not found with ID: " + feedbackId));
    }

    @Transactional(readOnly = true)
    public Page<Feedback> getAllFeedbacks(Pageable pageable) {
        return feedbackRepository.findAll(pageable);
    }

    // ==================== FEEDBACK QUERIES ====================

    @Transactional(readOnly = true)
    public Page<Feedback> getFeedbacksByUser(Long userId, Pageable pageable) {
        User user = userIdentityPort.findById(userId)
                .orElseThrow(() -> new NotFoundException("User not found with ID: " + userId));
        return feedbackRepository.findByUser(user, pageable);
    }

    @Transactional(readOnly = true)
    public Page<Feedback> getFeedbacksByReservation(Long reservationId, Pageable pageable) {
        Reservation reservation = reservationLookupPort.findById(reservationId)
                .orElseThrow(() -> new NotFoundException("Reservation not found with ID: " + reservationId));
        return feedbackRepository.findByReservation(reservation, pageable);
    }

    @Transactional(readOnly = true)
    public Page<Feedback> getFeedbacksByRating(Integer rating, Pageable pageable) {
        if (rating == null || rating < 1 || rating > 5) {
            throw new BusinessRuleException("Rating must be between 1 and 5.");
        }
        return feedbackRepository.findByRating(rating, pageable);
    }

    @Transactional(readOnly = true)
    public Page<Feedback> getFeedbacksByRatingRange(Integer minRating, Integer maxRating, Pageable pageable) {
        if (minRating == null || maxRating == null || minRating < 1 || maxRating > 5 || minRating > maxRating) {
            throw new BusinessRuleException("Invalid rating range. Min: 1-5, Max: 1-5, Min <= Max.");
        }
        return feedbackRepository.findByRatingBetween(minRating, maxRating, pageable);
    }

    @Transactional(readOnly = true)
    public Page<Feedback> getFeedbacksByDateRange(LocalDateTime startDate, LocalDateTime endDate, Pageable pageable) {
        if (startDate == null || endDate == null || startDate.isAfter(endDate)) {
            throw new BusinessRuleException("Start date must be before end date.");
        }
        return feedbackRepository.findByCreatedAtBetween(startDate, endDate, pageable);
    }

    @Transactional(readOnly = true)
    public List<Feedback> getRecentFeedbacks(int days) {
        LocalDateTime since = LocalDateTime.now().minusDays(days);
        return feedbackRepository.findRecentFeedbacks(since);
    }

    @Transactional(readOnly = true)
    public List<Feedback> getHighRatedFeedbacks() {
        return feedbackRepository.findHighRatedFeedbacks();
    }

    @Transactional(readOnly = true)
    public List<Feedback> getLowRatedFeedbacks() {
        return feedbackRepository.findLowRatedFeedbacks();
    }

    @Transactional(readOnly = true)
    public List<Feedback> getFeedbacksWithComments() {
        return feedbackRepository.findFeedbacksWithComments();
    }

    @Transactional(readOnly = true)
    public List<Feedback> getFeedbacksWithoutComments() {
        return feedbackRepository.findFeedbacksWithoutComments();
    }

    @Transactional(readOnly = true)
    public Optional<Feedback> getFeedbackByUserAndReservation(Long userId, Long reservationId) {
        return feedbackRepository.findByUserIdAndReservationId(userId, reservationId);
    }

    // ==================== FEEDBACK REPLY MANAGEMENT ====================

    @Transactional
    public FeedbackReply addReply(Long feedbackId, Long adminUserId, String message) {
        Feedback feedback = getFeedbackById(feedbackId);
        User adminUser = userIdentityPort.findById(adminUserId)
                .orElseThrow(() -> new NotFoundException("User not found with ID: " + adminUserId));

        // Validate admin role
        if (adminUser.getRole() != Role.ADMIN) {
            throw new BusinessRuleException("Only admin users can reply to feedback.");
        }

        if (message == null || message.trim().isEmpty()) {
            throw new BusinessRuleException("Reply message cannot be empty.");
        }

        FeedbackReply reply = new FeedbackReply(feedback, adminUser, message.trim());
        return feedbackReplyRepository.save(reply);
    }

    @Transactional
    public FeedbackReply updateReply(Long replyId, Long currentUserId, String message) {
        FeedbackReply reply = feedbackReplyRepository.findById(replyId)
                .orElseThrow(() -> new NotFoundException("Feedback reply not found with ID: " + replyId));

        validateReplyOwnership(reply, currentUserId);

        if (message == null || message.trim().isEmpty()) {
            throw new BusinessRuleException("Reply message cannot be empty.");
        }

        reply.setMessage(message.trim());
        return feedbackReplyRepository.save(reply);
    }

    @Transactional
    public void deleteReply(Long replyId, Long currentUserId) {
        FeedbackReply reply = feedbackReplyRepository.findById(replyId)
                .orElseThrow(() -> new NotFoundException("Feedback reply not found with ID: " + replyId));

        validateReplyOwnership(reply, currentUserId);
        feedbackReplyRepository.delete(reply);
    }

    @Transactional(readOnly = true)
    public List<FeedbackReply> getRepliesForFeedback(Long feedbackId) {
        Feedback feedback = getFeedbackById(feedbackId);
        return feedbackReplyRepository.findByFeedbackOrderByCreatedAtAsc(feedback);
    }

    @Transactional(readOnly = true)
    public Page<FeedbackReply> getRepliesByAdmin(Long adminUserId, Pageable pageable) {
        User adminUser = userIdentityPort.findById(adminUserId)
                .orElseThrow(() -> new NotFoundException("User not found with ID: " + adminUserId));

        if (adminUser.getRole() != Role.ADMIN) {
            throw new BusinessRuleException("User is not an admin.");
        }

        return feedbackReplyRepository.findByAdminUser(adminUser, pageable);
    }

    // ==================== STATISTICS AND ANALYTICS ====================

    @Transactional(readOnly = true)
    public Double getAverageRatingByReservation(Long reservationId) {
        return feedbackRepository.getAverageRatingByReservationId(reservationId);
    }

    @Transactional(readOnly = true)
    public Double getAverageRatingByUser(Long userId) {
        return feedbackRepository.getAverageRatingByUserId(userId);
    }

    @Transactional(readOnly = true)
    public Double getOverallAverageRating() {
        return feedbackRepository.getAverageRatingOverall();
    }

    @Transactional(readOnly = true)
    public List<Object[]> getRatingDistribution() {
        return feedbackRepository.getRatingDistribution();
    }

    @Transactional(readOnly = true)
    public long getFeedbackCountByRating(Integer rating) {
        if (rating == null || rating < 1 || rating > 5) {
            throw new BusinessRuleException("Rating must be between 1 and 5.");
        }
        return feedbackRepository.countByRating(rating);
    }

    @Transactional(readOnly = true)
    public long getFeedbackCountByUser(Long userId) {
        return feedbackRepository.countByUserId(userId);
    }

    @Transactional(readOnly = true)
    public long getFeedbackCountByReservation(Long reservationId) {
        return feedbackRepository.countByReservationId(reservationId);
    }

    @Transactional(readOnly = true)
    public long getReplyCountByFeedback(Long feedbackId) {
        return feedbackReplyRepository.countByFeedbackId(feedbackId);
    }

    // ==================== HELPER METHODS ====================

    private void validateFeedbackCreation(User user, Reservation reservation, Integer rating) {
        // Validate rating
        if (rating == null || rating < 1 || rating > 5) {
            throw new BusinessRuleException("Rating must be between 1 and 5.");
        }

        // Validate user role (only clients should give feedback)
        if (user.getRole() != Role.CLIENT) {
            throw new BusinessRuleException("Only clients can provide feedback.");
        }

        // Validate reservation belongs to user
        if (!Objects.equals(reservation.getClient().getId(), user.getId())) {
            throw new BusinessRuleException("User can only provide feedback for their own reservations.");
        }

        // Validate reservation is completed (check-out date has passed)
        if (!reservation.getCheckOut().isBefore(LocalDateTime.now().toLocalDate())) {
            throw new BusinessRuleException("Feedback can only be provided after check-out date.");
        }

        // Validate reservation is not cancelled and is confirmed (AUD-FDBK-001)
        if (reservation.getStatus() == ReservationStatus.CANCELLED) {
            throw new BusinessRuleException("Cannot provide feedback for a cancelled reservation.");
        }
        if (reservation.getStatus() != ReservationStatus.CONFIRMED) {
            throw new BusinessRuleException("Feedback can only be provided for confirmed reservations.");
        }
    }

    private void validateFeedbackOwnership(Feedback feedback, Long currentUserId) {
        if (!Objects.equals(feedback.getUser().getId(), currentUserId)) {
            throw new BusinessRuleException("Only the feedback author can modify their feedback.");
        }
    }

    private void validateReplyOwnership(FeedbackReply reply, Long currentUserId) {
        if (!Objects.equals(reply.getAdminUser().getId(), currentUserId)) {
            throw new BusinessRuleException("Only the reply author can modify their reply.");
        }
    }

    // ==================== DTO-AWARE METHODS ====================

    // Feedback DTO methods
    @Transactional
    public com.MyBooking.feedback.dto.FeedbackResponseDto createFeedbackAsDto(Long userId, Long reservationId, Integer rating, String comment) {
        Feedback feedback = createFeedback(userId, reservationId, rating, comment);
        return convertToFeedbackResponseDto(feedback);
    }

    @Transactional(readOnly = true)
    public com.MyBooking.feedback.dto.FeedbackResponseDto getFeedbackByIdAsDto(Long feedbackId) {
        Feedback feedback = getFeedbackById(feedbackId);
        return convertToFeedbackResponseDto(feedback);
    }

    @Transactional
    public com.MyBooking.feedback.dto.FeedbackResponseDto updateFeedbackAsDto(Long feedbackId, Long currentUserId, Integer rating, String comment) {
        Feedback feedback = updateFeedback(feedbackId, currentUserId, rating, comment);
        return convertToFeedbackResponseDto(feedback);
    }

    @Transactional
    public com.MyBooking.feedback.dto.FeedbackResponseDto updateFeedbackAsAdminAsDto(Long feedbackId, Integer rating, String comment) {
        Feedback feedback = getFeedbackById(feedbackId);
        
        if (rating != null && (rating < 1 || rating > 5)) {
            throw new BusinessRuleException("Rating must be between 1 and 5.");
        }

        if (rating != null) {
            feedback.setRating(rating);
        }
        if (comment != null) {
            feedback.setComment(comment);
        }

        feedback = feedbackRepository.save(feedback);
        return convertToFeedbackResponseDto(feedback);
    }

    @Transactional
    public void deleteFeedbackAsAdmin(Long feedbackId) {
        Feedback feedback = getFeedbackById(feedbackId);
        
        // Delete all replies first
        List<FeedbackReply> replies = feedbackReplyRepository.findByFeedback(feedback);
        feedbackReplyRepository.deleteAll(replies);
        
        feedbackRepository.delete(feedback);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getAllFeedbacksAsDto(Pageable pageable) {
        return mapFeedbackPageToDto(getAllFeedbacks(pageable));
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getFeedbacksByUserIdAsDto(Long userId, Pageable pageable) {
        return mapFeedbackPageToDto(getFeedbacksByUser(userId, pageable));
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getFeedbacksByReservationIdAsDto(Long reservationId, Pageable pageable) {
        return mapFeedbackPageToDto(getFeedbacksByReservation(reservationId, pageable));
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> searchFeedbacksAsDto(
            com.MyBooking.feedback.dto.FeedbackSearchCriteriaDto criteria,
            Pageable pageable) {
        return searchFeedbacksAsDto(criteria, pageable, true);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> searchFeedbacksAsDto(
            com.MyBooking.feedback.dto.FeedbackSearchCriteriaDto criteria,
            Pageable pageable,
            boolean includeAuthorIdentity) {
        if (criteria.getUserPublicId() != null) {
            Optional<User> user = userIdentityPort.findByPublicId(criteria.getUserPublicId());
            if (user.isEmpty()) {
                return Page.empty(pageable);
            }
            return mapFeedbackPageToDto(feedbackRepository.findByUserId(user.get().getId(), pageable), includeAuthorIdentity);
        } else if (criteria.getReservationPublicId() != null) {
            Optional<Reservation> reservation = reservationLookupPort.findByPublicId(criteria.getReservationPublicId());
            if (reservation.isEmpty()) {
                return Page.empty(pageable);
            }
            return mapFeedbackPageToDto(feedbackRepository.findByReservationId(reservation.get().getId(), pageable), includeAuthorIdentity);
        } else if (criteria.getMinRating() != null && criteria.getMaxRating() != null) {
            return mapFeedbackPageToDto(getFeedbacksByRatingRange(criteria.getMinRating(), criteria.getMaxRating(), pageable), includeAuthorIdentity);
        } else {
            return mapFeedbackPageToDto(feedbackRepository.findAll(pageable), includeAuthorIdentity);
        }
    }

    @Transactional(readOnly = true)
    public com.MyBooking.feedback.dto.FeedbackStatisticsDto getFeedbackStatistics() {
        // Basic statistics implementation
        com.MyBooking.feedback.dto.FeedbackStatisticsDto stats = new com.MyBooking.feedback.dto.FeedbackStatisticsDto();
        
        // Get total count
        long totalCount = feedbackRepository.count();
        stats.setTotalFeedbacks(totalCount);
        
        // Get average rating
        Double avgRating = feedbackRepository.getAverageRatingOverall();
        stats.setOverallAverageRating(avgRating);
        
        // Get rating distribution in a single GROUP BY query
        java.util.Map<Integer, Long> distribution = new java.util.HashMap<>();
        for (int i = 1; i <= 5; i++) {
            distribution.put(i, 0L);
        }
        for (Object[] row : feedbackRepository.getRatingDistribution()) {
            Integer rating = ((Number) row[0]).intValue();
            Long count = ((Number) row[1]).longValue();
            distribution.put(rating, count);
        }
        stats.setRatingDistribution(distribution);
        
        // Get feedbacks with/without comments using database count
        long withComments = feedbackRepository.countFeedbacksWithComments();
        stats.setFeedbacksWithComments(withComments);
        stats.setFeedbacksWithoutComments(Math.max(0L, totalCount - withComments));
        
        // Get high/low rated feedbacks (simplified implementation)
        long highRated = feedbackRepository.countByRatingBetween(4, 5);
        long lowRated = feedbackRepository.countByRatingBetween(1, 2);
        stats.setHighRatedFeedbacks(highRated);
        stats.setLowRatedFeedbacks(lowRated);
        
        return stats;
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getHighRatedFeedbacksAsDto(Pageable pageable) {
        return mapFeedbackPageToDto(feedbackRepository.findHighRatedFeedbacks(pageable));
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getLowRatedFeedbacksAsDto(Pageable pageable) {
        return mapFeedbackPageToDto(feedbackRepository.findLowRatedFeedbacks(pageable));
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getFeedbacksWithCommentsAsDto(Pageable pageable) {
        return mapFeedbackPageToDto(feedbackRepository.findFeedbacksWithComments(pageable));
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getFeedbacksWithoutCommentsAsDto(Pageable pageable) {
        return mapFeedbackPageToDto(feedbackRepository.findFeedbacksWithoutComments(pageable));
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getRecentFeedbacksAsDto(int days, Pageable pageable) {
        LocalDateTime since = LocalDateTime.now().minusDays(days);
        return mapFeedbackPageToDto(feedbackRepository.findRecentFeedbacks(since, pageable));
    }

    // Feedback Reply DTO methods
    @Transactional
    public com.MyBooking.feedback.dto.FeedbackReplyResponseDto createFeedbackReplyAsDto(Long feedbackId, Long adminUserId, String message) {
        FeedbackReply reply = addReply(feedbackId, adminUserId, message);
        return convertToFeedbackReplyResponseDto(reply);
    }

    @Transactional(readOnly = true)
    public com.MyBooking.feedback.dto.FeedbackReplyResponseDto getFeedbackReplyByIdAsDto(Long replyId) {
        FeedbackReply reply = feedbackReplyRepository.findById(replyId)
                .orElseThrow(() -> new NotFoundException("Feedback reply not found with ID: " + replyId));
        return convertToFeedbackReplyResponseDto(reply);
    }

    @Transactional
    public com.MyBooking.feedback.dto.FeedbackReplyResponseDto updateFeedbackReplyAsDto(Long replyId, Long currentUserId, String message) {
        FeedbackReply reply = updateReply(replyId, currentUserId, message);
        return convertToFeedbackReplyResponseDto(reply);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackReplyResponseDto> getFeedbackRepliesByFeedbackIdAsDto(Long feedbackId, Pageable pageable) {
        return feedbackReplyRepository.findByFeedbackId(feedbackId, pageable)
                .map(this::convertToFeedbackReplyResponseDto);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackReplyResponseDto> getFeedbackRepliesByAdminEmployeeIdAsDto(Long adminUserId, Pageable pageable) {
        Page<FeedbackReply> replies = getRepliesByAdmin(adminUserId, pageable);
        return replies.map(this::convertToFeedbackReplyResponseDto);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackReplyResponseDto> getAllFeedbackRepliesAsDto(Pageable pageable) {
        Page<FeedbackReply> replies = feedbackReplyRepository.findAll(pageable);
        return replies.map(this::convertToFeedbackReplyResponseDto);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackReplyResponseDto> getRecentFeedbackRepliesAsDto(int days, Pageable pageable) {
        LocalDateTime since = LocalDateTime.now().minusDays(days);
        return feedbackReplyRepository.findRecentReplies(since, pageable)
                .map(this::convertToFeedbackReplyResponseDto);
    }

    // Utility method to get user ID by email (legacy helper - use UserPrincipal.getId() instead)
    @Deprecated(forRemoval = true)
    @Transactional(readOnly = true)
    public Long getUserIdByEmail(String email) {
        User user = userIdentityPort.findByEmail(email)
                .orElseThrow(() -> new NotFoundException("User not found with email: " + email));
        return user.getId();
    }

    // ==================== IDP-T08 UUIDv7 PUBLIC API METHODS ====================

    @Transactional
    public com.MyBooking.feedback.dto.FeedbackResponseDto createFeedbackByReservationPublicIdAsDto(
            Long userId,
            UUID reservationPublicId,
            Integer rating,
            String comment) {
        Reservation reservation = reservationLookupPort.findByPublicIdAndClientId(reservationPublicId, userId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        Feedback feedback = createFeedback(userId, reservation.getId(), rating, comment);
        return convertToFeedbackResponseDto(feedback, false);
    }

    @Transactional(readOnly = true)
    public com.MyBooking.feedback.dto.FeedbackResponseDto getFeedbackByPublicIdAsDto(
            UUID feedbackPublicId,
            boolean includeAuthorIdentity) {
        Feedback feedback = feedbackRepository.findByPublicId(feedbackPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return convertToFeedbackResponseDto(feedback, includeAuthorIdentity);
    }

    @Transactional
    public com.MyBooking.feedback.dto.FeedbackResponseDto updateFeedbackByPublicIdAsDto(
            UUID feedbackPublicId,
            Long userId,
            Integer rating,
            String comment,
            boolean includeAuthorIdentity) {
        Feedback feedback = (userId != null)
                ? feedbackRepository.findByPublicIdAndUserId(feedbackPublicId, userId)
                        .orElseThrow(HotelSecurityEvaluator::resourceNotFound)
                : feedbackRepository.findByPublicId(feedbackPublicId)
                        .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        Feedback updated = updateFeedback(feedback.getId(), userId, rating, comment);
        return convertToFeedbackResponseDto(updated, includeAuthorIdentity);
    }

    @Transactional
    public void deleteFeedbackByPublicId(UUID feedbackPublicId, Long userId) {
        Feedback feedback = (userId != null)
                ? feedbackRepository.findByPublicIdAndUserId(feedbackPublicId, userId)
                        .orElseThrow(HotelSecurityEvaluator::resourceNotFound)
                : feedbackRepository.findByPublicId(feedbackPublicId)
                        .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        deleteFeedback(feedback.getId(), userId);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getFeedbacksByUserIdAsDto(
            Long userId,
            Pageable pageable,
            boolean includeAuthorIdentity) {
        return mapFeedbackPageToDto(feedbackRepository.findByUserId(userId, pageable), includeAuthorIdentity);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getFeedbacksByUserPublicIdAsDto(
            UUID userPublicId,
            Pageable pageable) {
        User user = userIdentityPort.findByPublicId(userPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return mapFeedbackPageToDto(feedbackRepository.findByUserId(user.getId(), pageable), true);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackResponseDto> getFeedbacksByReservationPublicIdAsDto(
            UUID reservationPublicId,
            Pageable pageable,
            boolean includeAuthorIdentity) {
        Reservation reservation = reservationLookupPort.findByPublicId(reservationPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return mapFeedbackPageToDto(feedbackRepository.findByReservationId(reservation.getId(), pageable), includeAuthorIdentity);
    }

    @Transactional
    public com.MyBooking.feedback.dto.FeedbackReplyResponseDto createFeedbackReplyByFeedbackPublicIdAsDto(
            UUID feedbackPublicId,
            Long adminUserId,
            String message) {
        Feedback feedback = feedbackRepository.findByPublicId(feedbackPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        FeedbackReply reply = addReply(feedback.getId(), adminUserId, message);
        return convertToFeedbackReplyResponseDto(reply);
    }

    @Transactional(readOnly = true)
    public com.MyBooking.feedback.dto.FeedbackReplyResponseDto getFeedbackReplyByPublicIdAsDto(UUID replyPublicId) {
        FeedbackReply reply = feedbackReplyRepository.findByPublicId(replyPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return convertToFeedbackReplyResponseDto(reply);
    }

    @Transactional
    public com.MyBooking.feedback.dto.FeedbackReplyResponseDto updateFeedbackReplyByPublicIdAsDto(
            UUID replyPublicId,
            Long currentUserId,
            String message) {
        FeedbackReply reply = feedbackReplyRepository.findByPublicId(replyPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        FeedbackReply updated = updateReply(reply.getId(), currentUserId, message);
        return convertToFeedbackReplyResponseDto(updated);
    }

    @Transactional
    public void deleteReplyByPublicId(UUID replyPublicId, Long currentUserId) {
        FeedbackReply reply = feedbackReplyRepository.findByPublicId(replyPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        deleteReply(reply.getId(), currentUserId);
    }

    @Transactional(readOnly = true)
    public Page<com.MyBooking.feedback.dto.FeedbackReplyResponseDto> getFeedbackRepliesByFeedbackPublicIdAsDto(
            UUID feedbackPublicId,
            Pageable pageable) {
        Feedback feedback = feedbackRepository.findByPublicId(feedbackPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return feedbackReplyRepository.findByFeedbackId(feedback.getId(), pageable)
                .map(this::convertToFeedbackReplyResponseDto);
    }

    // Conversion methods
    private Page<com.MyBooking.feedback.dto.FeedbackResponseDto> mapFeedbackPageToDto(Page<Feedback> feedbackPage) {
        return mapFeedbackPageToDto(feedbackPage, true);
    }

    private Page<com.MyBooking.feedback.dto.FeedbackResponseDto> mapFeedbackPageToDto(
            Page<Feedback> feedbackPage,
            boolean includeAuthorIdentity) {
        List<Long> feedbackIds = feedbackPage.getContent().stream()
                .map(Feedback::getId)
                .toList();
        java.util.Map<Long, List<FeedbackReply>> repliesByFeedbackId = feedbackIds.isEmpty()
                ? java.util.Map.of()
                : feedbackReplyRepository.findByFeedbackIdInOrderByCreatedAtAsc(feedbackIds).stream()
                        .collect(java.util.stream.Collectors.groupingBy(reply -> reply.getFeedback().getId()));
        return feedbackPage.map(feedback -> convertToFeedbackResponseDto(
                feedback,
                repliesByFeedbackId.getOrDefault(feedback.getId(), List.of()),
                includeAuthorIdentity
        ));
    }

    private com.MyBooking.feedback.dto.FeedbackResponseDto convertToFeedbackResponseDto(Feedback feedback) {
        return convertToFeedbackResponseDto(feedback, true);
    }

    private com.MyBooking.feedback.dto.FeedbackResponseDto convertToFeedbackResponseDto(
            Feedback feedback,
            boolean includeAuthorIdentity) {
        return convertToFeedbackResponseDto(feedback, getRepliesForFeedback(feedback.getId()), includeAuthorIdentity);
    }

    private com.MyBooking.feedback.dto.FeedbackResponseDto convertToFeedbackResponseDto(
            Feedback feedback,
            List<FeedbackReply> replies,
            boolean includeAuthorIdentity) {
        com.MyBooking.feedback.dto.FeedbackResponseDto dto = new com.MyBooking.feedback.dto.FeedbackResponseDto();
        dto.setPublicId(feedback.getPublicId());
        dto.setReservationPublicId(feedback.getReservation().getPublicId());
        dto.setReservationNumber(feedback.getReservation().getPublicId() != null
                ? feedback.getReservation().getPublicId().toString()
                : null);
        if (includeAuthorIdentity) {
            dto.setUserPublicId(feedback.getUser().getPublicId());
            dto.setUserEmail(feedback.getUser().getEmail());
        }
        dto.setUserName(feedback.getUser().getFirstName() + " " + feedback.getUser().getLastName());
        dto.setRating(feedback.getRating());
        dto.setComment(feedback.getComment());
        dto.setCreatedAt(feedback.getCreatedAt());
        dto.setUpdatedAt(feedback.getUpdatedAt());

        List<com.MyBooking.feedback.dto.FeedbackReplyResponseDto> replyDtos = replies.stream()
                .map(this::convertToFeedbackReplyResponseDto)
                .collect(java.util.stream.Collectors.toList());
        dto.setReplies(replyDtos);
        dto.setReplyCount((long) replyDtos.size());

        return dto;
    }

    private com.MyBooking.feedback.dto.FeedbackReplyResponseDto convertToFeedbackReplyResponseDto(FeedbackReply reply) {
        com.MyBooking.feedback.dto.FeedbackReplyResponseDto dto = new com.MyBooking.feedback.dto.FeedbackReplyResponseDto();
        dto.setPublicId(reply.getPublicId());
        dto.setFeedbackPublicId(reply.getFeedback().getPublicId());
        dto.setAdminUserPublicId(reply.getAdminUser().getPublicId());
        dto.setAdminUserName(reply.getAdminUser().getFirstName() + " " + reply.getAdminUser().getLastName());
        dto.setAdminUserEmail(reply.getAdminUser().getEmail());
        dto.setMessage(reply.getMessage());
        dto.setCreatedAt(reply.getCreatedAt());
        dto.setUpdatedAt(reply.getUpdatedAt());
        return dto;
    }
}
