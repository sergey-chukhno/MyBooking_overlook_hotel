package com.MyBooking.common.security;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.auth.service.IdentityProvisioningService;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.employee.domain.Employee;
import com.MyBooking.employee.domain.EmployeeStatus;
import com.MyBooking.employee.repository.EmployeeRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.convert.converter.Converter;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.util.StringUtils;

import java.net.URL;
import java.util.Collection;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * IDP-T07 (ADR-0003, ADR-0017, T-01, T-08, milestone-idp-architecture.md §4.2–4.3):
 * Converts a cryptographically verified RS256 {@link Jwt} into an authenticated
 * {@link DecoupledJwtAuthenticationToken} backed by a PostgreSQL-authoritative
 * {@link UserPrincipal} using the strict Three-Case Identity Resolution rules:
 * <ul>
 *   <li><b>Case 1 (Mapped External Identity):</b> Exact case-sensitive lookup via
 *       {@code (external_issuer, external_subject)}. Enforces {@code user.isEnabled()},
 *       authoritative domain {@link Role}, {@code EmployeeStatus.ACTIVE} + {@link Department}
 *       for employees, and configured single-property {@code assignedPropertyIds}.</li>
 *   <li><b>Case 3 (Existing Unlinked Email Collision — Fail Closed):</b> If {@code (iss, sub)}
 *       is unknown and {@code app_user} already contains a row matching {@code lower(email)},
 *       NEVER auto-link by email (even if {@code email_verified=true}). Throws
 *       {@link AccountLinkConflictException}.</li>
 *   <li><b>Case 2 (Eligible Client-Only JIT Provisioning):</b> Only when {@code (iss, sub)} is
 *       unknown, no email collision exists, {@code email_verified == true}, and Keycloak
 *       application roles permit {@code ROLE_CLIENT} with ZERO privileged application roles
 *       ({@code ROLE_EMPLOYEE}, {@code ROLE_ADMIN}) — filtering out built-in Keycloak default
 *       roles ({@code default-roles-mybooking}, {@code offline_access}, {@code uma_authorization}).</li>
 * </ul>
 */
public class JwtAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationConverter.class);

    private static final Set<String> APPLICATION_ROLES = Set.of(
            "ROLE_GUEST",
            "ROLE_CLIENT",
            "ROLE_HOUSEKEEPING",
            "ROLE_MAINTENANCE",
            "ROLE_FRONT_DESK",
            "ROLE_EVENT_COORDINATOR",
            "ROLE_REVENUE_MANAGER",
            "ROLE_PROPERTY_MANAGER",
            "ROLE_SUPER_ADMIN",
            "ROLE_AUDITOR",
            "ROLE_EMPLOYEE",
            "ROLE_ADMIN"
    );

    private final UserRepository userRepository;
    private final EmployeeRepository employeeRepository;
    private final IdentityProvisioningService identityProvisioningService;
    private final TenantContextResolver tenantContextResolver;

    public JwtAuthenticationConverter(
            UserRepository userRepository,
            EmployeeRepository employeeRepository,
            IdentityProvisioningService identityProvisioningService,
            TenantContextResolver tenantContextResolver
    ) {
        this.userRepository = userRepository;
        this.employeeRepository = employeeRepository;
        this.identityProvisioningService = identityProvisioningService;
        this.tenantContextResolver = tenantContextResolver;
    }

    @Override
    public AbstractAuthenticationToken convert(Jwt jwt) {
        String issuer = extractIssuer(jwt);
        String subject = jwt.getSubject();

        if (!StringUtils.hasText(issuer) || !StringUtils.hasText(subject)) {
            throw new BadCredentialsException("Invalid JWT token: missing mandatory 'iss' or 'sub' claim");
        }

        // Case 1: Exact case-sensitive lookup by (external_issuer, external_subject)
        Optional<User> mappedUser = userRepository.findByExternalIssuerAndExternalSubject(issuer, subject);
        User resolvedUser;

        if (mappedUser.isPresent()) {
            resolvedUser = mappedUser.get();
            logRoleDivergenceIfAny(jwt, resolvedUser, issuer, subject);
        } else {
            resolvedUser = handleUnmappedIdentity(jwt, issuer, subject);
        }

        // Enforce immediate account enablement check regardless of unexpired <5m JWT (T-08)
        if (!resolvedUser.isEnabled()) {
            log.warn("SECURITY_AUDIT [ACCOUNT_DISABLED]: Blocked request for disabled user publicId={} (iss={}, sub={})",
                    resolvedUser.getPublicId(), issuer, subject);
            throw new AccessDeniedException("ACCOUNT_DISABLED: This account has been disabled");
        }

        // Resolve Employee state (Department + EmployeeStatus.ACTIVE) for operational staff & management
        Department department = null;
        boolean activeEmployee = false;
        if (resolvedUser.getRole() != null && resolvedUser.getRole().isStaffOrManagement()) {
            Optional<Employee> employeeOpt = employeeRepository.findByUserId(resolvedUser.getId());
            if (employeeOpt.isPresent()) {
                Employee employee = employeeOpt.get();
                department = employee.getDepartment();
                activeEmployee = employee.getStatus() == EmployeeStatus.ACTIVE;
            }
            // Property-scoped operational staff MUST hold an ACTIVE Employee record (T-08)
            if (resolvedUser.getRole().requiresActiveEmployeeRecord() && !activeEmployee) {
                log.warn("SECURITY_AUDIT [INACTIVE_EMPLOYEE]: Blocked {} request for user publicId={} lacking ACTIVE Employee row",
                        resolvedUser.getRole(), resolvedUser.getPublicId());
                throw new AccessDeniedException("EMPLOYEE_INACTIVE: Active employee record required");
            }
        }

        Set<Long> assignedPropertyIds = tenantContextResolver.resolveAssignedPropertyIds(resolvedUser);

        UserPrincipal principal = new UserPrincipal(
                resolvedUser.getId(),
                resolvedUser.getPublicId(),
                resolvedUser.getEmail(),
                resolvedUser.getRole(),
                department,
                activeEmployee,
                assignedPropertyIds,
                resolvedUser.isEnabled()
        );

        return new DecoupledJwtAuthenticationToken(jwt, principal.getAuthorities(), principal);
    }

    private User handleUnmappedIdentity(Jwt jwt, String issuer, String subject) {
        String email = jwt.getClaimAsString("email");
        if (!StringUtils.hasText(email)) {
            throw new AccessDeniedException("JIT_PROVISIONING_DENIED: Missing required 'email' claim for unmapped identity");
        }
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);

        // Case 3: Existing Unlinked Email Collision -> FAIL CLOSED (NEVER auto-link by email, even if email_verified=true)
        if (userRepository.findByEmailIgnoreCase(normalizedEmail).isPresent()) {
            log.warn("SECURITY_AUDIT [CASE_3_EMAIL_COLLISION]: Unmapped (iss={}, sub={}) collided with existing app_user email",
                    issuer, subject);
            throw new AccountLinkConflictException(
                    "ACCOUNT_LINK_CONFLICT: Existing account matches this email; runtime auto-linking is prohibited");
        }

        // Case 2: Eligible Client-Only JIT Provisioning
        Boolean emailVerified = jwt.getClaimAsBoolean("email_verified");
        if (!Boolean.TRUE.equals(emailVerified)) {
            log.warn("SECURITY_AUDIT [JIT_UNVERIFIED_EMAIL]: Blocked JIT for (iss={}, sub={}) with email_verified={}",
                    issuer, subject, emailVerified);
            throw new AccessDeniedException("JIT_PROVISIONING_DENIED: Verified email is required for JIT provisioning");
        }

        Set<String> appRoles = extractApplicationRoles(jwt);
        boolean claimsPrivilegedRole = appRoles.stream()
                .anyMatch(r -> !"ROLE_CLIENT".equals(r) && !"ROLE_GUEST".equals(r));
        if (claimsPrivilegedRole) {
            log.warn("SECURITY_AUDIT [JIT_PRIVILEGED_ROLE_DENIED]: Blocked JIT attempt claiming privileged roles={} for (iss={}, sub={})",
                    appRoles, issuer, subject);
            throw new AccessDeniedException("JIT_PROVISIONING_DENIED: Privileged roles cannot be JIT provisioned");
        }
        if (!appRoles.contains("ROLE_CLIENT")) {
            log.warn("SECURITY_AUDIT [JIT_MISSING_CLIENT_ROLE]: Blocked JIT for (iss={}, sub={}) lacking ROLE_CLIENT (appRoles={})",
                    issuer, subject, appRoles);
            throw new AccessDeniedException("JIT_PROVISIONING_DENIED: ROLE_CLIENT is required for JIT provisioning");
        }

        String firstName = jwt.getClaimAsString("given_name");
        String lastName = jwt.getClaimAsString("family_name");
        try {
            return identityProvisioningService.provisionClientJit(issuer, subject, normalizedEmail, firstName, lastName);
        } catch (DataIntegrityViolationException raceEx) {
            // Concurrent first-login race: REQUIRES_NEW rolled back cleanly, so re-read
            // in a fresh query outside the aborted transaction.
            return userRepository.findByExternalIssuerAndExternalSubject(issuer, subject)
                    .orElseThrow(() -> {
                        log.warn("SECURITY_AUDIT [CASE_3_RACE_COLLISION]: Concurrent email collision during JIT for (iss={}, sub={})",
                                issuer, subject);
                        return new AccountLinkConflictException(
                                "ACCOUNT_LINK_CONFLICT: Existing account conflict detected during identity provisioning");
                    });
        }
    }

    private String extractIssuer(Jwt jwt) {
        URL issuerUrl = jwt.getIssuer();
        if (issuerUrl != null) {
            return issuerUrl.toExternalForm();
        }
        return jwt.getClaimAsString("iss");
    }

    /**
     * Extracts MyBooking application roles ({@code ROLE_CLIENT}, {@code ROLE_EMPLOYEE}, {@code ROLE_ADMIN})
     * from Keycloak {@code realm_access.roles}, ignoring built-in Keycloak default/technical roles
     * ({@code default-roles-mybooking}, {@code offline_access}, {@code uma_authorization}).
     */
    @SuppressWarnings("unchecked")
    private Set<String> extractApplicationRoles(Jwt jwt) {
        Set<String> found = new HashSet<>();
        Object realmAccessObj = jwt.getClaim("realm_access");
        if (realmAccessObj instanceof Map<?, ?> realmAccess) {
            Object rolesObj = realmAccess.get("roles");
            if (rolesObj instanceof Collection<?> roles) {
                for (Object roleObj : roles) {
                    if (roleObj != null) {
                        String upper = roleObj.toString().trim().toUpperCase(Locale.ROOT);
                        if (APPLICATION_ROLES.contains(upper)) {
                            found.add(upper);
                        }
                    }
                }
            }
        }
        return found;
    }

    private void logRoleDivergenceIfAny(Jwt jwt, User user, String issuer, String subject) {
        Set<String> tokenAppRoles = extractApplicationRoles(jwt);
        String dbRoleAuthority = "ROLE_" + user.getRole().name();
        if (!tokenAppRoles.isEmpty() && !tokenAppRoles.contains(dbRoleAuthority)) {
            log.warn("SECURITY_AUDIT [ROLE_DIVERGENCE]: PostgreSQL authoritative role={} differs from Keycloak token roles={} for publicId={} (iss={}, sub={})",
                    dbRoleAuthority, tokenAppRoles, user.getPublicId(), issuer, subject);
        }
    }

    /**
     * Specialized {@link JwtAuthenticationToken} exposing {@link UserPrincipal} as the primary principal
     * so controllers can inject {@code @AuthenticationPrincipal UserPrincipal}.
     */
    public static class DecoupledJwtAuthenticationToken extends JwtAuthenticationToken {
        private final UserPrincipal userPrincipal;

        public DecoupledJwtAuthenticationToken(
                Jwt jwt,
                Collection<? extends GrantedAuthority> authorities,
                UserPrincipal userPrincipal
        ) {
            super(jwt, authorities, userPrincipal.getUsername());
            this.userPrincipal = userPrincipal;
            setAuthenticated(true);
        }

        @Override
        public Object getPrincipal() {
            return userPrincipal;
        }

        public UserPrincipal getUserPrincipal() {
            return userPrincipal;
        }
    }
}
