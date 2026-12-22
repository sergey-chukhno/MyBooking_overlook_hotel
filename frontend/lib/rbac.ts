/**
 * Canonical 10-role hospitality RBAC helpers mirroring Spring Boot's
 * {@code Role} enum and {@code HotelSecurityEvaluator} predicates.
 *
 * UI capability checks improve navigation and UX only; Spring Boot remains
 * the sole backend authorization authority (zero-trust BFF).
 */

export const CANONICAL_ROLES = [
  "GUEST",
  "CLIENT",
  "HOUSEKEEPING",
  "MAINTENANCE",
  "FRONT_DESK",
  "EVENT_COORDINATOR",
  "REVENUE_MANAGER",
  "PROPERTY_MANAGER",
  "SUPER_ADMIN",
  "AUDITOR",
] as const;

export const LEGACY_ROLES = ["EMPLOYEE", "ADMIN"] as const;

export type CanonicalRole = (typeof CANONICAL_ROLES)[number];
export type LegacyRole = (typeof LEGACY_ROLES)[number];
export type UserRole = CanonicalRole | LegacyRole;

/**
 * Assignable canonical roles shown in admin user-management dropdowns.
 * Excludes GUEST and legacy aliases (EMPLOYEE / ADMIN) to prevent UI confusion.
 */
export const CANONICAL_ASSIGNABLE_ROLES: readonly CanonicalRole[] = [
  "CLIENT",
  "HOUSEKEEPING",
  "MAINTENANCE",
  "FRONT_DESK",
  "EVENT_COORDINATOR",
  "REVENUE_MANAGER",
  "PROPERTY_MANAGER",
  "SUPER_ADMIN",
  "AUDITOR",
] as const;

const ROLE_LABELS: Record<CanonicalRole, string> = {
  GUEST: "Guest",
  CLIENT: "Client",
  HOUSEKEEPING: "Housekeeping",
  MAINTENANCE: "Maintenance",
  FRONT_DESK: "Front Desk",
  EVENT_COORDINATOR: "Event Coordinator",
  REVENUE_MANAGER: "Revenue Manager",
  PROPERTY_MANAGER: "Property Manager",
  SUPER_ADMIN: "Super Admin",
  AUDITOR: "Auditor",
};

const CANONICAL_ROLE_SET = new Set<string>(CANONICAL_ROLES);

/**
 * Normalizes legacy role aliases for UI badges and role selectors:
 *  - ADMIN -> SUPER_ADMIN
 *  - EMPLOYEE -> FRONT_DESK
 *  - unknown / null -> GUEST
 */
export function normalizeRoleForDisplay(role: UserRole | string | null | undefined): CanonicalRole {
  if (!role) {
    return "GUEST";
  }
  const normalized = role.trim().toUpperCase();
  if (normalized === "ADMIN") {
    return "SUPER_ADMIN";
  }
  if (normalized === "EMPLOYEE") {
    return "FRONT_DESK";
  }
  if (CANONICAL_ROLE_SET.has(normalized)) {
    return normalized as CanonicalRole;
  }
  return "GUEST";
}

export function getRoleLabel(role: UserRole | string | null | undefined): string {
  return ROLE_LABELS[normalizeRoleForDisplay(role)];
}

export function isClientRole(role: UserRole | string | null | undefined): boolean {
  return normalizeRoleForDisplay(role) === "CLIENT";
}

export function isReadOnlyAuditor(role: UserRole | string | null | undefined): boolean {
  return normalizeRoleForDisplay(role) === "AUDITOR";
}

export function isGlobalScopeRole(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return canonical === "SUPER_ADMIN" || canonical === "AUDITOR";
}

export function canSwitchProperties(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return canonical !== "GUEST" && canonical !== "CLIENT";
}

export function canAccessAdminConsole(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "SUPER_ADMIN" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "REVENUE_MANAGER" ||
    canonical === "EVENT_COORDINATOR" ||
    canonical === "AUDITOR"
  );
}

export function canAccessEmployeeConsole(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "HOUSEKEEPING" ||
    canonical === "MAINTENANCE" ||
    canonical === "FRONT_DESK" ||
    canonical === "EVENT_COORDINATOR" ||
    canonical === "REVENUE_MANAGER" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "SUPER_ADMIN"
  );
}

export function canManageProperties(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return canonical === "SUPER_ADMIN" || canonical === "PROPERTY_MANAGER";
}

export function canManageUsers(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return canonical === "SUPER_ADMIN" || canonical === "PROPERTY_MANAGER";
}

export function canViewUsers(role: UserRole | string | null | undefined): boolean {
  return canManageUsers(role) || isReadOnlyAuditor(role);
}

export function canManageRooms(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "SUPER_ADMIN" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "REVENUE_MANAGER"
  );
}

export function canViewRooms(role: UserRole | string | null | undefined): boolean {
  return canManageRooms(role) || isReadOnlyAuditor(role);
}

export function canManageRoomStatus(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "HOUSEKEEPING" ||
    canonical === "MAINTENANCE" ||
    canonical === "FRONT_DESK" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "SUPER_ADMIN"
  );
}

export function canManageReservations(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "FRONT_DESK" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "SUPER_ADMIN"
  );
}

export function canViewReservations(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canManageReservations(role) ||
    canonical === "REVENUE_MANAGER" ||
    isReadOnlyAuditor(role)
  );
}

export function canAccessEmployeeBookings(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "FRONT_DESK" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "SUPER_ADMIN"
  );
}

export function canManageEvents(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "EVENT_COORDINATOR" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "SUPER_ADMIN"
  );
}

export function canViewEvents(role: UserRole | string | null | undefined): boolean {
  return canManageEvents(role) || isReadOnlyAuditor(role);
}

export function canManageEmployees(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return canonical === "PROPERTY_MANAGER" || canonical === "SUPER_ADMIN";
}

export function canViewEmployees(role: UserRole | string | null | undefined): boolean {
  return canManageEmployees(role) || isReadOnlyAuditor(role);
}

export function canManageFeedback(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "FRONT_DESK" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "SUPER_ADMIN"
  );
}

export function canViewFeedback(role: UserRole | string | null | undefined): boolean {
  return canManageFeedback(role) || isReadOnlyAuditor(role);
}

export function canManageLoyalty(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "REVENUE_MANAGER" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "SUPER_ADMIN"
  );
}

export function canViewLoyalty(role: UserRole | string | null | undefined): boolean {
  return canManageLoyalty(role) || isReadOnlyAuditor(role);
}

export function canViewAnalytics(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return (
    canonical === "REVENUE_MANAGER" ||
    canonical === "PROPERTY_MANAGER" ||
    canonical === "SUPER_ADMIN" ||
    canonical === "AUDITOR"
  );
}

export function canManageSettings(role: UserRole | string | null | undefined): boolean {
  const canonical = normalizeRoleForDisplay(role);
  return canonical === "SUPER_ADMIN" || canonical === "PROPERTY_MANAGER";
}

export function getDefaultWorkspacePath(role: UserRole | string | null | undefined): string {
  const canonical = normalizeRoleForDisplay(role);
  if (canonical === "AUDITOR") {
    return "/admin/audit";
  }
  if (canAccessAdminConsole(canonical)) {
    return "/admin";
  }
  if (canonical === "HOUSEKEEPING" || canonical === "MAINTENANCE") {
    return "/employee/housekeeping";
  }
  if (canonical === "FRONT_DESK") {
    return "/employee/front-desk";
  }
  if (canAccessEmployeeConsole(canonical)) {
    return "/employee/dashboard";
  }
  return "/rooms";
}
