package com.MyBooking.common.security;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.common.exception.NotFoundException;
import com.MyBooking.employee.domain.Department;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * IDP-T08 / IDP-T09 / P4-W2-T02 (ADR-0017, ADR-0021):
 * Central Policy Enforcement Point (PEP) for granular 10-role hospitality RBAC,
 * department ABAC, and DB-backed multi-property tenancy enforcement.
 */
@Component("hotelSecurity")
public class HotelSecurityEvaluator {

    public static final String GENERIC_NOT_FOUND_MESSAGE = "Resource not found";

    private final TenantContextResolver tenantContextResolver;

    public HotelSecurityEvaluator(TenantContextResolver tenantContextResolver) {
        this.tenantContextResolver = tenantContextResolver;
    }

    /**
     * Global platform admin ({@code SUPER_ADMIN} or legacy {@code ADMIN}).
     */
    public boolean isSuperAdmin(Authentication authentication) {
        UserPrincipal principal = extractEnabledPrincipal(authentication);
        return principal != null && principal.getDomainRole() != null && principal.getDomainRole().isGlobalAdmin();
    }

    /**
     * Strictly read-only compliance auditor ({@code AUDITOR}).
     */
    public boolean isReadOnlyAuditor(Authentication authentication) {
        UserPrincipal principal = extractEnabledPrincipal(authentication);
        return principal != null && principal.getDomainRole() != null && principal.getDomainRole().isReadOnlyAuditor();
    }

    /**
     * Cross-property or property-level read-only access for admin/audit views (never grants writes to AUDITOR).
     */
    public boolean canReadAdminData(Authentication authentication) {
        UserPrincipal principal = extractEnabledPrincipal(authentication);
        if (principal == null || principal.getDomainRole() == null) {
            return false;
        }
        Role role = principal.getDomainRole();
        if (role.hasCrossPropertyReadAccess()) {
            return true;
        }
        return role == Role.PROPERTY_MANAGER && principal.isActiveEmployee();
    }

    /**
     * Returns {@code true} if the caller is an enabled global admin ({@code SUPER_ADMIN}/{@code ADMIN})
     * or an enabled property-scoped staff/management role holding an {@code ACTIVE} HR employee record.
     * Fails closed for {@code CLIENT}, {@code GUEST}, and {@code AUDITOR}.
     */
    public boolean isActiveEmployee(Authentication authentication) {
        UserPrincipal principal = extractEnabledPrincipal(authentication);
        if (principal == null || principal.getDomainRole() == null) {
            return false;
        }
        Role role = principal.getDomainRole();
        if (role.isGlobalAdmin()) {
            return true;
        }
        return role.isPropertyScopedStaff() && principal.isActiveEmployee();
    }

    /**
     * Enforces department-scoped ABAC for staff resources (e.g., announcements, department tasks).
     */
    public boolean canAccessDepartment(Authentication authentication, Department targetDepartment) {
        UserPrincipal principal = extractEnabledPrincipal(authentication);
        if (principal == null || principal.getDomainRole() == null) {
            return false;
        }
        Role role = principal.getDomainRole();
        if (role.hasCrossPropertyReadAccess()) {
            return true;
        }
        if (!role.isPropertyScopedStaff() || !principal.isActiveEmployee()) {
            return false;
        }
        if (role == Role.PROPERTY_MANAGER || targetDepartment == null || targetDepartment == Department.ALL) {
            return true;
        }
        Department callerDept = principal.getDepartment();
        return callerDept != null && (callerDept == Department.ALL || callerDept == targetDepartment);
    }

    /**
     * Enforces DB-backed multi-property tenancy scope for staff, management, and auditor calls.
     */
    public boolean hasPropertyAccess(Authentication authentication, Long propertyId) {
        UserPrincipal principal = extractEnabledPrincipal(authentication);
        if (principal == null || principal.getDomainRole() == null) {
            return false;
        }
        boolean allowedRole = isActiveEmployee(authentication) || isReadOnlyAuditor(authentication);
        if (!allowedRole) {
            return false;
        }
        if (propertyId == null) {
            return !principal.getAssignedPropertyIds().isEmpty();
        }
        return principal.getAssignedPropertyIds().contains(propertyId);
    }

    public boolean hasDefaultPropertyAccess(Authentication authentication) {
        return hasPropertyAccess(authentication, tenantContextResolver.getDefaultPropertyId());
    }

    // ==================== GRANULAR 10-ROLE CAPABILITY PREDICATES (P4-W2-T02) ====================

    /** Housekeeping room-status updates & cleaning task execution. */
    public boolean canManageHousekeeping(Authentication authentication) {
        return hasActiveStaffRole(authentication,
                Role.HOUSEKEEPING, Role.FRONT_DESK, Role.PROPERTY_MANAGER, Role.EMPLOYEE);
    }

    /** Maintenance OOO/OOS room status, equipment & engineering tasks. */
    public boolean canManageMaintenance(Authentication authentication) {
        return hasActiveStaffRole(authentication,
                Role.MAINTENANCE, Role.PROPERTY_MANAGER, Role.EMPLOYEE);
    }

    /** Room inventory creation, pricing, and configuration. */
    public boolean canManageRoomCatalog(Authentication authentication) {
        return hasActiveStaffRole(authentication,
                Role.REVENUE_MANAGER, Role.PROPERTY_MANAGER);
    }

    /** Front desk & management reservation operations (check-in/out, booking CRUD). */
    public boolean canManageReservations(Authentication authentication) {
        return hasActiveStaffRole(authentication,
                Role.FRONT_DESK, Role.PROPERTY_MANAGER);
    }

    /** Read-only reservation visibility (includes AUDITOR and REVENUE_MANAGER). */
    public boolean canViewReservations(Authentication authentication) {
        return isReadOnlyAuditor(authentication)
                || hasActiveStaffRole(authentication,
                Role.FRONT_DESK, Role.REVENUE_MANAGER, Role.PROPERTY_MANAGER);
    }

    /** Installations, events, BEOs, and event booking management. */
    public boolean canManageEvents(Authentication authentication) {
        return hasActiveStaffRole(authentication,
                Role.EVENT_COORDINATOR, Role.PROPERTY_MANAGER);
    }

    /** Read-only event administration visibility (includes AUDITOR). */
    public boolean canViewAdminEvents(Authentication authentication) {
        return isReadOnlyAuditor(authentication) || canManageEvents(authentication);
    }

    /** Pricing, rate plans, and loyalty promotions/points administration. */
    public boolean canManagePricingAndLoyalty(Authentication authentication) {
        return hasActiveStaffRole(authentication,
                Role.REVENUE_MANAGER, Role.PROPERTY_MANAGER);
    }

    /** Read-only loyalty administration visibility (includes AUDITOR). */
    public boolean canViewAdminLoyalty(Authentication authentication) {
        return isReadOnlyAuditor(authentication) || canManagePricingAndLoyalty(authentication);
    }

    /** Staff HR management (employees, shifts, leave approvals, trainings) within assigned property. */
    public boolean canManagePropertyStaff(Authentication authentication) {
        return hasActiveStaffRole(authentication, Role.PROPERTY_MANAGER);
    }

    /** Read-only HR/employee visibility (includes AUDITOR). */
    public boolean canViewPropertyStaff(Authentication authentication) {
        return isReadOnlyAuditor(authentication) || canManagePropertyStaff(authentication);
    }

    /** Guest feedback moderation & replies. */
    public boolean canManageFeedback(Authentication authentication) {
        return hasActiveStaffRole(authentication,
                Role.FRONT_DESK, Role.PROPERTY_MANAGER);
    }

    /** Financial, occupancy & operational analytics (read-only). */
    public boolean canViewAnalytics(Authentication authentication) {
        return isReadOnlyAuditor(authentication)
                || hasActiveStaffRole(authentication,
                Role.REVENUE_MANAGER, Role.PROPERTY_MANAGER);
    }

    /**
     * Returns {@code true} if the authenticated caller is an enabled global admin
     * ({@code SUPER_ADMIN}/{@code ADMIN}) or owns {@code targetUserPublicId}.
     */
    public boolean isSelfOrAdmin(Authentication authentication, UUID targetUserPublicId) {
        UserPrincipal principal = extractEnabledPrincipal(authentication);
        if (principal == null || targetUserPublicId == null) {
            return false;
        }
        if (principal.getDomainRole() != null && principal.getDomainRole().isGlobalAdmin()) {
            return true;
        }
        return targetUserPublicId.equals(principal.getPublicId());
    }

    public static NotFoundException resourceNotFound() {
        return new NotFoundException(GENERIC_NOT_FOUND_MESSAGE);
    }

    private boolean hasActiveStaffRole(Authentication authentication, Role... allowedRoles) {
        UserPrincipal principal = extractEnabledPrincipal(authentication);
        if (principal == null || principal.getDomainRole() == null) {
            return false;
        }
        Role role = principal.getDomainRole();
        if (role.isGlobalAdmin()) {
            return true;
        }
        if (role.isReadOnlyAuditor()) {
            return false;
        }
        if (!principal.isActiveEmployee()) {
            return false;
        }
        for (Role allowed : allowedRoles) {
            if (role == allowed) {
                return true;
            }
        }
        return false;
    }

    private UserPrincipal extractEnabledPrincipal(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            return null;
        }
        Object rawPrincipal = authentication.getPrincipal();
        if (!(rawPrincipal instanceof UserPrincipal principal)) {
            return null;
        }
        return principal.isEnabled() ? principal : null;
    }
}
