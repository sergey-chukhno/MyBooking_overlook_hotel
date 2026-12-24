import { describe, expect, it } from "vitest";
import {
  CANONICAL_ASSIGNABLE_ROLES,
  CANONICAL_ROLES,
  canAccessAdminConsole,
  canAccessEmployeeBookings,
  canAccessEmployeeConsole,
  canManageEmployees,
  canManageEvents,
  canManageFeedback,
  canManageLoyalty,
  canManageProperties,
  canManageReservations,
  canManageRoomStatus,
  canManageRooms,
  canManageSettings,
  canManageUsers,
  canSwitchProperties,
  canViewAnalytics,
  canViewEmployees,
  canViewEvents,
  canViewFeedback,
  canViewLoyalty,
  canViewReservations,
  canViewRooms,
  canViewUsers,
  getDefaultWorkspacePath,
  getRoleBadgeClass,
  getRoleLabel,
  isClientRole,
  isGlobalScopeRole,
  isReadOnlyAuditor,
  normalizeRoleForDisplay,
} from "@/lib/rbac";
import { getActivePropertyId, setActivePropertyId } from "@/lib/property-memory";

describe("10-role hospitality RBAC helpers", () => {
  it("defines all 10 canonical hospitality roles and excludes legacy/GUEST from assignable dropdowns", () => {
    expect(CANONICAL_ROLES).toHaveLength(10);
    expect(CANONICAL_ASSIGNABLE_ROLES).toHaveLength(9);
    expect(CANONICAL_ASSIGNABLE_ROLES).not.toContain("GUEST");
    expect(CANONICAL_ASSIGNABLE_ROLES).not.toContain("ADMIN");
    expect(CANONICAL_ASSIGNABLE_ROLES).not.toContain("EMPLOYEE");
  });

  it("normalizes legacy aliases (ADMIN -> SUPER_ADMIN, EMPLOYEE -> FRONT_DESK) for UI display", () => {
    expect(normalizeRoleForDisplay("ADMIN")).toBe("SUPER_ADMIN");
    expect(normalizeRoleForDisplay("EMPLOYEE")).toBe("FRONT_DESK");
    expect(normalizeRoleForDisplay(null)).toBe("GUEST");
    expect(normalizeRoleForDisplay(undefined)).toBe("GUEST");
    expect(normalizeRoleForDisplay("UNKNOWN_ROLE")).toBe("GUEST");

    expect(getRoleLabel("ADMIN")).toBe("Super Admin");
    expect(getRoleLabel("SUPER_ADMIN")).toBe("Super Admin");
    expect(getRoleLabel("EMPLOYEE")).toBe("Front Desk");
    expect(getRoleLabel("FRONT_DESK")).toBe("Front Desk");
    expect(getRoleLabel("HOUSEKEEPING")).toBe("Housekeeping");
    expect(getRoleLabel("MAINTENANCE")).toBe("Maintenance");
    expect(getRoleLabel("EVENT_COORDINATOR")).toBe("Event Coordinator");
    expect(getRoleLabel("REVENUE_MANAGER")).toBe("Revenue Manager");
    expect(getRoleLabel("PROPERTY_MANAGER")).toBe("Property Manager");
    expect(getRoleLabel("AUDITOR")).toBe("Auditor");
    expect(getRoleLabel("CLIENT")).toBe("Client");
    expect(getRoleLabel("GUEST")).toBe("Guest");
    expect(getRoleBadgeClass("SUPER_ADMIN")).not.toBe(getRoleBadgeClass("AUDITOR"));
    expect(getRoleBadgeClass("HOUSEKEEPING")).not.toBe(getRoleBadgeClass("FRONT_DESK"));
    expect(getRoleBadgeClass("PROPERTY_MANAGER")).not.toBe(getRoleBadgeClass("CLIENT"));
    expect(getRoleBadgeClass("ADMIN")).toBe(getRoleBadgeClass("SUPER_ADMIN"));
    expect(getRoleBadgeClass("EMPLOYEE")).toBe(getRoleBadgeClass("FRONT_DESK"));
  });

  it("enforces console access and default workspace paths across all 10 roles", () => {
    // Executive / Management admin console roles
    for (const role of [
      "SUPER_ADMIN",
      "ADMIN",
      "PROPERTY_MANAGER",
      "REVENUE_MANAGER",
      "EVENT_COORDINATOR",
    ] as const) {
      expect(canAccessAdminConsole(role)).toBe(true);
      expect(getDefaultWorkspacePath(role)).toBe("/admin");
    }

    // Compliance Auditor lands on dedicated /admin/audit workspace
    expect(canAccessAdminConsole("AUDITOR")).toBe(true);
    expect(getDefaultWorkspacePath("AUDITOR")).toBe("/admin/audit");

    // Operational staff roles land on their purpose-built workspaces
    for (const role of ["HOUSEKEEPING", "MAINTENANCE"] as const) {
      expect(canAccessAdminConsole(role)).toBe(false);
      expect(canAccessEmployeeConsole(role)).toBe(true);
      expect(getDefaultWorkspacePath(role)).toBe("/employee/housekeeping");
    }

    for (const role of ["FRONT_DESK", "EMPLOYEE"] as const) {
      expect(canAccessAdminConsole(role)).toBe(false);
      expect(canAccessEmployeeConsole(role)).toBe(true);
      expect(getDefaultWorkspacePath(role)).toBe("/employee/front-desk");
    }

    // Auditor is admin read-only console, not employee operational console
    expect(canAccessEmployeeConsole("AUDITOR")).toBe(false);

    // Guests & clients
    for (const role of ["GUEST", "CLIENT"] as const) {
      expect(canAccessAdminConsole(role)).toBe(false);
      expect(canAccessEmployeeConsole(role)).toBe(false);
      expect(canSwitchProperties(role)).toBe(false);
      expect(getDefaultWorkspacePath(role)).toBe("/rooms");
    }
    expect(isClientRole("CLIENT")).toBe(true);
    expect(isClientRole("GUEST")).toBe(false);
  });

  it("restricts HOUSEKEEPING and MAINTENANCE from Employee Bookings while allowing room status", () => {
    for (const role of ["HOUSEKEEPING", "MAINTENANCE"] as const) {
      expect(canManageRoomStatus(role)).toBe(true);
      expect(canAccessEmployeeBookings(role)).toBe(false);
      expect(canManageReservations(role)).toBe(false);
      expect(canSwitchProperties(role)).toBe(true);
    }

    for (const role of ["FRONT_DESK", "EMPLOYEE"] as const) {
      expect(canManageRoomStatus(role)).toBe(true);
      expect(canAccessEmployeeBookings(role)).toBe(true);
      expect(canManageReservations(role)).toBe(true);
      expect(canManageFeedback(role)).toBe(true);
    }
  });

  it("scopes EVENT_COORDINATOR and REVENUE_MANAGER to their domain tabs in Admin Console", () => {
    expect(canViewEvents("EVENT_COORDINATOR")).toBe(true);
    expect(canManageEvents("EVENT_COORDINATOR")).toBe(true);
    expect(canViewUsers("EVENT_COORDINATOR")).toBe(false);
    expect(canViewAnalytics("EVENT_COORDINATOR")).toBe(false);
    expect(canManageSettings("EVENT_COORDINATOR")).toBe(false);

    expect(canViewAnalytics("REVENUE_MANAGER")).toBe(true);
    expect(canManageRooms("REVENUE_MANAGER")).toBe(true);
    expect(canManageLoyalty("REVENUE_MANAGER")).toBe(false);
    expect(canViewLoyalty("REVENUE_MANAGER")).toBe(false);
    expect(canViewReservations("REVENUE_MANAGER")).toBe(true);
    expect(canManageReservations("REVENUE_MANAGER")).toBe(false);
    expect(canViewUsers("REVENUE_MANAGER")).toBe(false);
    expect(canManageSettings("REVENUE_MANAGER")).toBe(false);
  });

  it("grants AUDITOR global read-only visibility across all admin views with zero write capabilities", () => {
    expect(isReadOnlyAuditor("AUDITOR")).toBe(true);
    expect(isGlobalScopeRole("AUDITOR")).toBe(true);
    expect(canSwitchProperties("AUDITOR")).toBe(true);

    // Read views enabled
    expect(canViewUsers("AUDITOR")).toBe(true);
    expect(canViewRooms("AUDITOR")).toBe(true);
    expect(canViewReservations("AUDITOR")).toBe(true);
    expect(canViewEvents("AUDITOR")).toBe(true);
    expect(canViewEmployees("AUDITOR")).toBe(true);
    expect(canViewFeedback("AUDITOR")).toBe(true);
    expect(canViewLoyalty("AUDITOR")).toBe(true);
    expect(canViewAnalytics("AUDITOR")).toBe(true);

    // Every write/manage capability disabled
    expect(canManageProperties("AUDITOR")).toBe(false);
    expect(canManageUsers("AUDITOR")).toBe(false);
    expect(canManageRooms("AUDITOR")).toBe(false);
    expect(canManageRoomStatus("AUDITOR")).toBe(false);
    expect(canManageReservations("AUDITOR")).toBe(false);
    expect(canManageEvents("AUDITOR")).toBe(false);
    expect(canManageEmployees("AUDITOR")).toBe(false);
    expect(canManageFeedback("AUDITOR")).toBe(false);
    expect(canManageLoyalty("AUDITOR")).toBe(false);
    expect(canManageSettings("AUDITOR")).toBe(false);
  });

  it("grants SUPER_ADMIN full management capabilities and scopes PROPERTY_MANAGER away from global Users & Loyalty", () => {
    for (const role of ["SUPER_ADMIN", "ADMIN"] as const) {
      expect(canManageProperties(role)).toBe(true);
      expect(canManageUsers(role)).toBe(true);
      expect(canViewUsers(role)).toBe(true);
      expect(canManageRooms(role)).toBe(true);
      expect(canManageReservations(role)).toBe(true);
      expect(canManageEvents(role)).toBe(true);
      expect(canManageEmployees(role)).toBe(true);
      expect(canManageFeedback(role)).toBe(true);
      expect(canManageLoyalty(role)).toBe(true);
      expect(canViewLoyalty(role)).toBe(true);
      expect(canViewAnalytics(role)).toBe(true);
      expect(canManageSettings(role)).toBe(true);
    }

    expect(canManageUsers("PROPERTY_MANAGER")).toBe(false);
    expect(canViewUsers("PROPERTY_MANAGER")).toBe(false);
    expect(canManageLoyalty("PROPERTY_MANAGER")).toBe(false);
    expect(canViewLoyalty("PROPERTY_MANAGER")).toBe(false);
    expect(canManageProperties("PROPERTY_MANAGER")).toBe(true);
    expect(canManageRooms("PROPERTY_MANAGER")).toBe(true);
    expect(canManageReservations("PROPERTY_MANAGER")).toBe(true);
    expect(canManageEvents("PROPERTY_MANAGER")).toBe(true);
    expect(canManageEmployees("PROPERTY_MANAGER")).toBe(true);
    expect(canManageFeedback("PROPERTY_MANAGER")).toBe(true);
    expect(canViewAnalytics("PROPERTY_MANAGER")).toBe(true);
    expect(canManageSettings("PROPERTY_MANAGER")).toBe(true);

    expect(isGlobalScopeRole("SUPER_ADMIN")).toBe(true);
    expect(isGlobalScopeRole("PROPERTY_MANAGER")).toBe(false);
  });

  it("stores active property publicId strictly in memory", () => {
    setActivePropertyId(null);
    expect(getActivePropertyId()).toBeNull();

    const uuid = "01950000-0000-7000-8000-000000000001";
    setActivePropertyId(uuid);
    expect(getActivePropertyId()).toBe(uuid);

    setActivePropertyId(null);
    expect(getActivePropertyId()).toBeNull();
  });
});
