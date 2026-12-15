package com.MyBooking.auth.controller;

import com.MyBooking.auth.domain.NotificationPreference;
import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.dto.AdminUserCreateDto;
import com.MyBooking.auth.dto.AdminUserUpdateDto;
import com.MyBooking.auth.dto.ClientProfileUpdateDto;
import com.MyBooking.auth.dto.NotificationPreferenceResponseDto;
import com.MyBooking.auth.dto.NotificationPreferenceUpdateDto;
import com.MyBooking.auth.dto.UserResponseDto;
import com.MyBooking.auth.service.AuthService;
import com.MyBooking.common.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * IDP-T07 / IDP-T08 (ADR-0021 / OWASP API3:2023):
 * REST Controller for authenticated caller profile, notification preferences,
 * and admin user lifecycle management.
 *
 * <p>Uses narrow, operation-specific DTOs exclusively (zero raw JPA entity serialization
 * or deserialization) and RFC 9562 UUIDv7 {@code publicId} external identifiers.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    @Autowired
    private AuthService authService;

    /**
     * Authoritative authenticated caller identity endpoint returning sanitized
     * {@link UserResponseDto} with UUIDv7 {@code publicId}, {@code role},
     * {@code department}, and {@code enabled} status.
     */
    @GetMapping("/me")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<UserResponseDto> getMe(@AuthenticationPrincipal UserPrincipal principal) {
        User user = authService.getUserById(principal.getId());
        return ResponseEntity.ok(UserResponseDto.from(user, principal.getDepartment()));
    }

    /**
     * Get authenticated caller profile.
     */
    @GetMapping("/profile")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<UserResponseDto> getProfile(@AuthenticationPrincipal UserPrincipal principal) {
        User user = authService.getUserById(principal.getId());
        return ResponseEntity.ok(UserResponseDto.from(user, principal.getDepartment()));
    }

    /**
     * Update authenticated caller profile using narrow {@link ClientProfileUpdateDto}
     * (blocks mass assignment of {@code id}, {@code publicId}, {@code email}, {@code role}, {@code enabled}).
     */
    @PutMapping("/profile")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<UserResponseDto> updateProfile(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody ClientProfileUpdateDto request) {
        User updatedUser = authService.updateUserProfile(
            principal.getEmail(),
            request.getFirstName(),
            request.getLastName(),
            request.getPhone(),
            request.getAddress(),
            request.getBirthDate()
        );
        return ResponseEntity.ok(UserResponseDto.from(updatedUser, principal.getDepartment()));
    }

    /**
     * Get caller notification preferences as narrow {@link NotificationPreferenceResponseDto}
     * scoped by {@code (userPublicId, notificationType)} with zero internal {@code BIGINT id}.
     */
    @GetMapping("/notification-preferences")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<List<NotificationPreferenceResponseDto>> getNotificationPreferences(
            @AuthenticationPrincipal UserPrincipal principal) {
        List<NotificationPreferenceResponseDto> preferences = authService
            .getUserNotificationPreferences(principal.getEmail())
            .stream()
            .map(NotificationPreferenceResponseDto::from)
            .toList();
        return ResponseEntity.ok(preferences);
    }

    /**
     * Update caller notification preference.
     */
    @PutMapping("/notification-preferences")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<NotificationPreferenceResponseDto> updateNotificationPreference(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody NotificationPreferenceUpdateDto request) {
        NotificationPreference updatedPreference = authService.updateNotificationPreference(
            principal.getEmail(),
            request.getNotificationType(),
            request.getEmailEnabled(),
            request.getSmsEnabled(),
            request.getPushEnabled()
        );
        return ResponseEntity.ok(NotificationPreferenceResponseDto.from(updatedPreference));
    }

    /**
     * Get all users (Admin only) as sanitized {@link UserResponseDto} list.
     */
    @GetMapping("/users")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canReadAdminData(authentication)")
    public ResponseEntity<List<UserResponseDto>> getAllUsers() {
        List<UserResponseDto> users = authService.getAllUsers()
            .stream()
            .map(UserResponseDto::from)
            .toList();
        return ResponseEntity.ok(users);
    }

    /**
     * Get users by role (Admin only) as sanitized {@link UserResponseDto} list.
     */
    @GetMapping("/users/role/{role}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canReadAdminData(authentication)")
    public ResponseEntity<List<UserResponseDto>> getUsersByRole(@PathVariable Role role) {
        List<UserResponseDto> users = authService.getUsersByRole(role)
            .stream()
            .map(UserResponseDto::from)
            .toList();
        return ResponseEntity.ok(users);
    }

    /**
     * Provision a federated domain user without storing domain passwords (Admin only).
     */
    @PostMapping("/users")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<UserResponseDto> createUser(@Valid @RequestBody AdminUserCreateDto request) {
        User createdUser = authService.createFederatedUser(
            request.getEmail(),
            request.getFirstName(),
            request.getLastName(),
            request.getPhone(),
            request.getAddress(),
            request.getBirthDate(),
            request.getRole(),
            request.getExternalIssuer(),
            request.getExternalSubject(),
            request.getEnabled()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(UserResponseDto.from(createdUser));
    }

    /**
     * Get user by UUIDv7 {@code publicId} (Admin only).
     */
    @GetMapping("/users/{publicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canReadAdminData(authentication)")
    public ResponseEntity<UserResponseDto> getUserByPublicId(@PathVariable UUID publicId) {
        User user = authService.getUserByPublicId(publicId);
        return ResponseEntity.ok(UserResponseDto.from(user));
    }

    /**
     * Update user by UUIDv7 {@code publicId} using narrow {@link AdminUserUpdateDto} (Admin only).
     */
    @PutMapping("/users/{publicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<UserResponseDto> updateUser(
            @PathVariable UUID publicId,
            @Valid @RequestBody AdminUserUpdateDto request) {
        User updatedUser = authService.updateUserByPublicId(
            publicId,
            request.getEmail(),
            request.getFirstName(),
            request.getLastName(),
            request.getPhone(),
            request.getAddress(),
            request.getBirthDate(),
            request.getRole(),
            request.getEnabled()
        );
        return ResponseEntity.ok(UserResponseDto.from(updatedUser));
    }

    /**
     * Delete user by UUIDv7 {@code publicId} (Admin only).
     */
    @DeleteMapping("/users/{publicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.isSuperAdmin(authentication)")
    public ResponseEntity<Void> deleteUser(@PathVariable UUID publicId) {
        authService.deleteUserByPublicId(publicId);
        return ResponseEntity.noContent().build();
    }

    /**
     * Logout user (stateless acknowledgement; full RP/back-channel logout lives in Next.js BFF).
     */
    @PostMapping("/logout")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Void> logout(@AuthenticationPrincipal UserPrincipal principal) {
        if (principal != null) {
            authService.logoutUser(principal.getEmail());
        }
        return ResponseEntity.ok().build();
    }

    /**
     * Health check endpoint.
     */
    @GetMapping("/health")
    public ResponseEntity<String> health() {
        return ResponseEntity.ok("Auth service is running");
    }
}
