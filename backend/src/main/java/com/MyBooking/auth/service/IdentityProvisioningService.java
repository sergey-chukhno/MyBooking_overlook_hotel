package com.MyBooking.auth.service;

import com.MyBooking.auth.domain.NotificationPreference;
import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.NotificationPreferenceRepository;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.common.port.LoyaltyAccountPort;
import com.MyBooking.common.security.AccountLinkConflictException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.util.Locale;
import java.util.Optional;

/**
 * IDP-T07 (T-01 / milestone-idp-architecture.md §4.2):
 * Handles Case 2 Client-Only Just-In-Time (JIT) provisioning inside a dedicated
 * {@code REQUIRES_NEW} transaction so concurrent first-login races recover cleanly
 * without violating {@code uq_app_user_external_identity} or creating duplicate
 * {@link LoyaltyAccount} records.
 */
@Service
public class IdentityProvisioningService {

    private static final Logger log = LoggerFactory.getLogger(IdentityProvisioningService.class);

    private final UserRepository userRepository;
    private final LoyaltyAccountPort loyaltyAccountPort;
    private final NotificationPreferenceRepository notificationPreferenceRepository;

    public IdentityProvisioningService(
            UserRepository userRepository,
            LoyaltyAccountPort loyaltyAccountPort,
            NotificationPreferenceRepository notificationPreferenceRepository
    ) {
        this.userRepository = userRepository;
        this.loyaltyAccountPort = loyaltyAccountPort;
        this.notificationPreferenceRepository = notificationPreferenceRepository;
    }

    /**
     * Atomically provisions a brand-new {@code Role.CLIENT} {@link User} + default
     * {@link LoyaltyAccount} + default {@link NotificationPreference} records.
     *
     * <p>Re-checks Case 1 and Case 3 inside the transaction to guarantee zero
     * race-condition email-collision auto-linking.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public User provisionClientJit(
            String issuer,
            String subject,
            String rawEmail,
            String firstName,
            String lastName
    ) {
        // Re-check Case 1 inside REQUIRES_NEW in case a concurrent request just provisioned this (iss, sub)
        Optional<User> alreadyMapped = userRepository.findByExternalIssuerAndExternalSubject(issuer, subject);
        if (alreadyMapped.isPresent()) {
            return alreadyMapped.get();
        }

        String normalizedEmail = rawEmail.trim().toLowerCase(Locale.ROOT);

        // Re-check Case 3: NEVER auto-link to an existing app_user by email (T-01)
        if (userRepository.findByEmailIgnoreCase(normalizedEmail).isPresent()) {
            log.warn("SECURITY_AUDIT [CASE_3_EMAIL_COLLISION]: Rejected JIT provisioning for unmapped (iss={}, sub={}) matching existing email",
                    issuer, subject);
            throw new AccountLinkConflictException(
                    "ACCOUNT_LINK_CONFLICT: An existing account matches this email and requires controlled admin migration");
        }

        User newClient = new User();
        newClient.setExternalIssuer(issuer);
        newClient.setExternalSubject(subject);
        newClient.setEmail(normalizedEmail);
        newClient.setPassword(null); // Keycloak owns credentials
        newClient.setFirstName(sanitizeName(firstName, "Guest"));
        newClient.setLastName(sanitizeName(lastName, "User"));
        newClient.setPhone("+10000000000"); // Placeholder until guest updates profile
        newClient.setAddress("Not provided");
        newClient.setBirthDate(LocalDate.of(1990, 1, 1));
        newClient.setRole(Role.CLIENT);
        newClient.setEmailVerified(true);
        newClient.setEnabled(true);

        // Let DataIntegrityViolationException propagate so Spring cleanly rolls back
        // this REQUIRES_NEW transaction (in PostgreSQL, querying inside an aborted
        // transaction or dirty Hibernate session fails with HHH000099). The caller
        // (JwtAuthenticationConverter) recovers by re-reading (iss, sub) in a fresh query.
        User saved = userRepository.saveAndFlush(newClient);

        loyaltyAccountPort.ensureLoyaltyAccountExists(saved);
        notificationPreferenceRepository.save(new NotificationPreference(saved, "RESERVATION", true, false, true));
        notificationPreferenceRepository.save(new NotificationPreference(saved, "FEEDBACK", true, false, true));

        log.info("JIT provisioned new CLIENT user publicId={} for (iss={}, sub={})",
                saved.getPublicId(), issuer, subject);
        return saved;
    }

    private String sanitizeName(String value, String fallback) {
        if (!StringUtils.hasText(value)) {
            return fallback;
        }
        String trimmed = value.trim();
        return trimmed.length() > 50 ? trimmed.substring(0, 50) : trimmed;
    }
}
