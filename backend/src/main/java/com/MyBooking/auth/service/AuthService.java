// Service responsibilities: User Registration - Create new users with validation
// User Authentication - Login with JWT token generation
// Password Management - Hashing, validation, reset flow
// Profile Management - Update user information
// Role Management - Assign and validate user roles
// Notification Preferences - Manage user notification settings

package com.MyBooking.auth.service;

import com.MyBooking.auth.domain.NotificationPreference;
import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.NotificationPreferenceRepository;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.NotFoundException;
import com.MyBooking.common.port.EmployeeDirectoryPort;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class AuthService {

    @Autowired
    private UserRepository userRepository;
    
    @Autowired
    private NotificationPreferenceRepository notificationPreferenceRepository;
    
    @Autowired
    private PasswordEncoder passwordEncoder;
    
    @Autowired
    private EmployeeDirectoryPort employeeDirectoryPort;

    /**
     * Register a new user with default CLIENT role
     */
    public User registerUser(String email, String password, String firstName, String lastName, String phone, String address, LocalDate birthDate) {
        return registerUser(email, password, firstName, lastName, phone, address, birthDate, Role.CLIENT);
    }
    
    /**
     * Register a new user with specified role
     */
    public User registerUser(String email, String password, String firstName, String lastName, String phone, String address, LocalDate birthDate, Role role) {
        validateRawPassword(password);
        String normalizedEmail = normalizeEmail(email);
        // Validate email uniqueness
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }
        
        // Create new user
        User user = new User();
        user.setEmail(normalizedEmail);
        user.setPassword(passwordEncoder.encode(password));
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setPhone(phone);
        user.setAddress(address);
        user.setBirthDate(birthDate);
        user.setRole(role);
        
        
        User savedUser;
        try {
            savedUser = userRepository.save(user);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }
        
        // Create default notification preferences
        createDefaultNotificationPreferences(savedUser);
        
        // If user has EMPLOYEE role, automatically create employee record
        if (role == Role.EMPLOYEE) {
            createEmployeeRecord(savedUser);
        }
        
        return savedUser;
    }

    /**
     * Authenticate user (legacy local password login retired in IDP-T06/IDP-T07; authentication is delegated to Keycloak OIDC).
     */
    public String authenticateUser(String email, String password) {
        throw new BusinessRuleException("Local password authentication is retired; authenticate via Keycloak OIDC BFF");
    }

    /**
     * Get user profile by email
     */
    @Transactional(readOnly = true)
    public User getUserProfile(String email) {
        String normalizedEmail = normalizeEmail(email);
        return userRepository.findByEmail(normalizedEmail)
            .orElseThrow(() -> new NotFoundException("User not found with email: " + normalizedEmail));
    }

    /**
     * Update user profile
     */
    public User updateUserProfile(String email, String firstName, String lastName, String phone, String address, LocalDate birthDate) {
        User user = getUserProfile(email);
        
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setPhone(phone);
        user.setAddress(address);
        user.setBirthDate(birthDate);

        return userRepository.save(user);
    }

    /**
     * Change user password
     */
    public void changePassword(String email, String currentPassword, String newPassword) {
        validateRawPassword(newPassword);
        User user = getUserProfile(email);
        
        if (!passwordEncoder.matches(currentPassword, user.getPassword())) {
            throw new BusinessRuleException("Current password is incorrect");
        }
        
        user.setPassword(passwordEncoder.encode(newPassword));
        userRepository.save(user);
    }

    /**
     * Reset password (for forgot password flow)
     */
    public void resetPassword(String email, String newPassword) {
        validateRawPassword(newPassword);
        User user = getUserProfile(email);
        
        user.setPassword(passwordEncoder.encode(newPassword));
        userRepository.save(user);
    }


    /**
     * Get user notification preferences
     */
    @Transactional(readOnly = true)
    public List<NotificationPreference> getUserNotificationPreferences(String email) {
        User user = getUserProfile(email);
        return notificationPreferenceRepository.findByUser(user);
    }

    /**
     * Update notification preferences
     */
    public NotificationPreference updateNotificationPreference(String email, String notificationType, 
                                                              Boolean emailEnabled, Boolean smsEnabled, Boolean pushEnabled) {
        if (emailEnabled == null || smsEnabled == null || pushEnabled == null) {
            throw new BusinessRuleException("Notification preference flags cannot be null");
        }
        User user = getUserProfile(email);
        User lockedUser = userRepository.findByIdForUpdate(user.getId())
            .orElseThrow(() -> new NotFoundException("User not found with ID: " + user.getId()));
        
        Optional<NotificationPreference> existing = notificationPreferenceRepository
            .findByUserAndNotificationType(lockedUser, notificationType);
        
        if (existing.isPresent()) {
            NotificationPreference preference = existing.get();
            preference.setEmailEnabled(emailEnabled);
            preference.setSmsEnabled(smsEnabled);
            preference.setPushEnabled(pushEnabled);
            return notificationPreferenceRepository.save(preference);
        } else {
            NotificationPreference preference = new NotificationPreference(lockedUser, notificationType, emailEnabled, smsEnabled, pushEnabled);
            return notificationPreferenceRepository.save(preference);
        }
    }


    /**
     * Get all users (Admin only)
     */
    @Transactional(readOnly = true)
    public List<User> getAllUsers() {
        return userRepository.findAll();
    }

    /**
     * Get all users with pagination (Admin only)
     */
    @Transactional(readOnly = true)
    public org.springframework.data.domain.Page<User> getAllUsers(org.springframework.data.domain.Pageable pageable) {
        return userRepository.findAll(pageable);
    }

    /**
     * Get users by role
     */
    @Transactional(readOnly = true)
    public List<User> getUsersByRole(Role role) {
        return userRepository.findByRole(role);
    }

    @Transactional(readOnly = true)
    public long countUsersByRole(Role role) {
        return userRepository.countByRole(role);
    }

    /**
     * Get user by ID (internal)
     */
    @Transactional(readOnly = true)
    public User getUserById(Long userId) {
        return userRepository.findById(userId)
            .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    /**
     * IDP-T08: Get user by external UUIDv7 {@code publicId} (uniform anti-oracle 404).
     */
    @Transactional(readOnly = true)
    public User getUserByPublicId(UUID publicId) {
        return userRepository.findByPublicId(publicId)
            .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    /**
     * IDP-T07 / IDP-T08: Admin user provisioning binding optional {@code (externalIssuer, externalSubject)}
     * without accepting or storing domain passwords.
     */
    public User createFederatedUser(
            String email,
            String firstName,
            String lastName,
            String phone,
            String address,
            LocalDate birthDate,
            Role role,
            String externalIssuer,
            String externalSubject,
            Boolean enabled
    ) {
        String normalizedEmail = normalizeEmail(email);
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }

        String trimmedIssuer = externalIssuer != null && !externalIssuer.isBlank() ? externalIssuer.trim() : null;
        String trimmedSubject = externalSubject != null && !externalSubject.isBlank() ? externalSubject.trim() : null;
        if ((trimmedIssuer == null) != (trimmedSubject == null)) {
            throw new BusinessRuleException("externalIssuer and externalSubject must both be provided or both omitted");
        }
        if (trimmedIssuer != null && userRepository.existsByExternalIssuerAndExternalSubject(trimmedIssuer, trimmedSubject)) {
            throw new BusinessRuleException("External identity is already linked to an existing user");
        }

        User user = new User();
        user.setEmail(normalizedEmail);
        user.setPassword(null);
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setPhone(phone);
        user.setAddress(address);
        user.setBirthDate(birthDate);
        user.setRole(role);
        user.setExternalIssuer(trimmedIssuer);
        user.setExternalSubject(trimmedSubject);
        user.setEnabled(enabled == null || enabled);
        user.setEmailVerified(trimmedIssuer != null);

        User savedUser;
        try {
            savedUser = userRepository.save(user);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            throw new BusinessRuleException("User already exists with the supplied email or external identity");
        }

        createDefaultNotificationPreferences(savedUser);
        if (role == Role.EMPLOYEE) {
            createEmployeeRecord(savedUser);
        }
        return savedUser;
    }

    /**
     * IDP-T08: Update user by external UUIDv7 {@code publicId} (Admin only).
     */
    public User updateUserByPublicId(
            UUID publicId,
            String email,
            String firstName,
            String lastName,
            String phone,
            String address,
            LocalDate birthDate,
            Role role,
            Boolean enabled
    ) {
        User user = userRepository.findByPublicIdForUpdate(publicId)
            .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        String normalizedEmail = normalizeEmail(email);

        if (!user.getEmail().equals(normalizedEmail) && userRepository.existsByEmail(normalizedEmail)) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }

        user.setEmail(normalizedEmail);
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setPhone(phone);
        user.setAddress(address);
        user.setBirthDate(birthDate);
        user.setRole(role);
        if (enabled != null) {
            user.setEnabled(enabled);
        }

        User savedUser;
        try {
            savedUser = userRepository.save(user);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }
        if (role == Role.EMPLOYEE) {
            createEmployeeRecord(savedUser);
        }
        return savedUser;
    }

    /**
     * IDP-T08: Delete user by external UUIDv7 {@code publicId} (Admin only).
     */
    public void deleteUserByPublicId(UUID publicId) {
        User user = getUserByPublicId(publicId);
        List<NotificationPreference> prefs = notificationPreferenceRepository.findByUser(user);
        if (!prefs.isEmpty()) {
            notificationPreferenceRepository.deleteAll(prefs);
        }
        employeeDirectoryPort.deleteByUserIdIfPresent(user.getId());
        userRepository.delete(user);
    }

    /**
     * Create user (Admin only)
     */
    public User createUser(String email, String password, String firstName, String lastName, 
                          String phone, String address, LocalDate birthDate, Role role) {
        validateRawPassword(password);
        String normalizedEmail = normalizeEmail(email);
        // Validate email uniqueness
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }
        
        // Create new user
        User user = new User();
        user.setEmail(normalizedEmail);
        user.setPassword(passwordEncoder.encode(password));
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setPhone(phone);
        user.setAddress(address);
        user.setBirthDate(birthDate);
        user.setRole(role);
        
        User savedUser;
        try {
            savedUser = userRepository.save(user);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }
        
        // Create default notification preferences
        createDefaultNotificationPreferences(savedUser);
        
        if (role == Role.EMPLOYEE) {
            createEmployeeRecord(savedUser);
        }
        
        return savedUser;
    }

    /**
     * Update user (Admin only)
     */
    public User updateUser(Long userId, String email, String firstName, String lastName, 
                          String phone, String address, LocalDate birthDate, Role role) {
        User user = userRepository.findByIdForUpdate(userId)
            .orElseThrow(() -> new NotFoundException("User not found with ID: " + userId));
        String normalizedEmail = normalizeEmail(email);
        
        // Check if email is being changed and if it's unique
        if (!user.getEmail().equals(normalizedEmail) && userRepository.existsByEmail(normalizedEmail)) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }
        
        user.setEmail(normalizedEmail);
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setPhone(phone);
        user.setAddress(address);
        user.setBirthDate(birthDate);
        user.setRole(role);
        
        User savedUser;
        try {
            savedUser = userRepository.save(user);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            throw new BusinessRuleException("Email already exists: " + normalizedEmail);
        }
        if (role == Role.EMPLOYEE) {
            createEmployeeRecord(savedUser);
        }
        return savedUser;
    }

    private String normalizeEmail(String email) {
        return email == null ? null : email.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private void validateRawPassword(String password) {
        if (password == null || password.isBlank() || password.length() < 8) {
            throw new BusinessRuleException("Password must be at least 8 characters");
        }
    }

    /**
     * Delete user (Admin only)
     */
    public void deleteUser(Long userId) {
        User user = getUserById(userId);
        userRepository.delete(user);
    }


    /**
     * Logout user (invalidate token)
     */
    public void logoutUser(String token) {
        // Basic implementation: just log the logout
        // In a real application, you would:
        // 1. Add token to blacklist
        // 2. Store in Redis or database
        // 3. Check blacklist in JWT filter
        
        // For now, just validate token format and log
        if (token == null || token.trim().isEmpty()) {
            throw new BusinessRuleException("Token is required");
        }
        
        System.out.println("User logged out successfully with token: " + token.substring(0, Math.min(20, token.length())) + "...");
    }

    /**
     * Create default notification preferences for new user
     */
   private void createDefaultNotificationPreferences(User user) {
    if (user.getRole() == Role.CLIENT) {
        // Clients get reservation-related notifications
        String[] clientTypes = {"RESERVATION", "FEEDBACK"};
        
        for (String type : clientTypes) {
            NotificationPreference preference = new NotificationPreference(
                user, type, false, false, true  // email: false, sms: false, push: true
            );
            notificationPreferenceRepository.save(preference);
        }
    } else if (user.getRole() == Role.EMPLOYEE || user.getRole() == Role.ADMIN) {
        // Employees and admins get announcement notifications
        String[] employeeTypes = {"ANNOUNCEMENT"};
        
        for (String type : employeeTypes) {
            NotificationPreference preference = new NotificationPreference(
                user, type, false, false, true  // email: false, sms: false, push: true
            );
            notificationPreferenceRepository.save(preference);
        }
    }
    }
    
    /**
     * Create employee record for a user with EMPLOYEE role
     */
    private void createEmployeeRecord(User user) {
        employeeDirectoryPort.ensureDefaultEmployeeRecord(user);
    }
}