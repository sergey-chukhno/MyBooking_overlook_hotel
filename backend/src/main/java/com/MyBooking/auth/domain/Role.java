package com.MyBooking.auth.domain;

/**
 * Enterprise Hospitality RBAC Roles (P4-W2-T02).
 *
 * <p>Canonical 10 hospitality roles:
 * {@link #GUEST}, {@link #CLIENT}, {@link #HOUSEKEEPING}, {@link #MAINTENANCE},
 * {@link #FRONT_DESK}, {@link #EVENT_COORDINATOR}, {@link #REVENUE_MANAGER},
 * {@link #PROPERTY_MANAGER}, {@link #SUPER_ADMIN}, and {@link #AUDITOR}.
 *
 * <p>{@link #EMPLOYEE} (mapped to {@code FRONT_DESK} capability tier) and
 * {@link #ADMIN} (mapped to {@code SUPER_ADMIN} global capability tier) are
 * retained strictly as internal legacy aliases for existing seed rows and tests;
 * frontend role selectors expose only the 10 canonical hospitality roles.
 */
public enum Role {
    GUEST,
    CLIENT,
    HOUSEKEEPING,
    MAINTENANCE,
    FRONT_DESK,
    EVENT_COORDINATOR,
    REVENUE_MANAGER,
    PROPERTY_MANAGER,
    SUPER_ADMIN,
    AUDITOR,

    /** Legacy operational staff alias (maps to FRONT_DESK capability tier). */
    EMPLOYEE,

    /** Legacy global administrator alias (maps to SUPER_ADMIN capability tier). */
    ADMIN;

    public boolean isGlobalAdmin() {
        return this == SUPER_ADMIN || this == ADMIN;
    }

    public boolean isReadOnlyAuditor() {
        return this == AUDITOR;
    }

    public boolean isManagement() {
        return this == PROPERTY_MANAGER || isGlobalAdmin();
    }

    public boolean isPropertyScopedStaff() {
        return this == HOUSEKEEPING
                || this == MAINTENANCE
                || this == FRONT_DESK
                || this == EVENT_COORDINATOR
                || this == REVENUE_MANAGER
                || this == PROPERTY_MANAGER
                || this == EMPLOYEE;
    }

    public boolean isStaffOrManagement() {
        return isPropertyScopedStaff() || isGlobalAdmin();
    }

    public boolean hasCrossPropertyReadAccess() {
        return isGlobalAdmin() || isReadOnlyAuditor();
    }

    public boolean requiresActiveEmployeeRecord() {
        return isPropertyScopedStaff();
    }
}
