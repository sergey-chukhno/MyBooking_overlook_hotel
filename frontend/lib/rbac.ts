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

const ROLE_BADGE_CLASSES: Record<CanonicalRole, string> = {
  SUPER_ADMIN:
    "border-[#E08E45]/45 bg-[#E08E45]/15 text-[#A85917] dark:text-[#F0A45D]",
  PROPERTY_MANAGER:
    "border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300",
  AUDITOR:
    "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  REVENUE_MANAGER:
    "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  EVENT_COORDINATOR:
    "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  FRONT_DESK:
    "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  HOUSEKEEPING:
    "border-teal-500/40 bg-teal-500/15 text-teal-700 dark:text-teal-300",
  MAINTENANCE:
    "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-300",
  CLIENT:
    "border-slate-500/35 bg-slate-500/15 text-slate-700 dark:text-slate-300",
  GUEST:
    "border-slate-500/35 bg-slate-500/15 text-slate-700 dark:text-slate-300",
};

/**
 * Returns harmonized DS-001 Dark & Light Tailwind pill classes for any canonical
 * or legacy role alias.
 */
export function getRoleBadgeClass(role: UserRole | string | null | undefined): string {
  return ROLE_BADGE_CLASSES[normalizeRoleForDisplay(role)];
}

const DEPARTMENT_BADGE_CLASSES: Record<string, string> = {
  HOUSEKEEPING:
    "border-teal-500/40 bg-teal-500/15 text-teal-700 dark:text-teal-300",
  FRONT_DESK:
    "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  MAINTENANCE:
    "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-300",
  MANAGEMENT:
    "border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300",
  SECURITY:
    "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  FOOD_AND_BEVERAGE:
    "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  ALL: "border-[#E08E45]/45 bg-[#E08E45]/15 text-[#A85917] dark:text-[#F0A45D]",
};

/**
 * Returns harmonized DS-001 Dark & Light Tailwind pill classes for any hotel
 * department (accepts both snake_case and space-separated labels).
 */
export function getDepartmentBadgeClass(department: string | null | undefined): string {
  const key = (department ?? "").trim().toUpperCase().replace(/\s+/g, "_");
  return DEPARTMENT_BADGE_CLASSES[key] ?? DEPARTMENT_BADGE_CLASSES.ALL;
}

const EVENT_CATEGORY_BADGE_CLASSES: Record<string, string> = {
  SPA: "border-teal-500/40 bg-teal-500/15 text-teal-700 dark:text-teal-300",
  CONFERENCE: "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  WEDDING: "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  YOGA_CLASS: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  FITNESS: "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-300",
  WORKSHOP: "border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300",
  MEETING: "border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  TRAINING: "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  SOCIAL: "border-[#E08E45]/45 bg-[#E08E45]/15 text-[#A85917] dark:text-[#F0A45D]",
};

/**
 * Returns harmonized DS-001 Dark & Light Tailwind pill classes for any hotel
 * event category (accepts both snake_case and space-separated labels).
 */
export function getEventCategoryBadgeClass(category: string | null | undefined): string {
  const key = (category ?? "").trim().toUpperCase().replace(/\s+/g, "_");
  return EVENT_CATEGORY_BADGE_CLASSES[key] ?? EVENT_CATEGORY_BADGE_CLASSES.SOCIAL;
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
  return normalizeRoleForDisplay(role) === "SUPER_ADMIN";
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
  return normalizeRoleForDisplay(role) === "SUPER_ADMIN";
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
