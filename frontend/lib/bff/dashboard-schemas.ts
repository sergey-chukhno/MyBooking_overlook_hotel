import { z } from "zod";

/**
 * Shared Zod v4 runtime schemas and response types for BFF dashboard composition
 * (`/api/bff/dashboard/admin`, `/api/bff/dashboard/staff`).
 *
 * All nullable fields use `.nullish()` so Spring Boot Jackson `null` values pass
 * cleanly without false-positive schema failures. `nullableNumber` accepts JSON
 * numbers and BigDecimal numeric strings, preserves `null`/`undefined` (never
 * silently coercing `null` to `0`), and rejects non-numeric strings.
 *
 * Intentionally free of `server-only` so client API helpers can reuse the exact
 * composed response TypeScript types with zero duplication.
 */

const nullableNumber = z
  .union([
    z.number().finite(),
    z
      .string()
      .regex(/^-?\d+(?:\.\d+)?$/)
      .transform((val) => Number(val)),
  ])
  .nullish();

export const AdminDashboardScopeSchema = z.enum(["command", "analytics", "audit"]);
export type AdminDashboardScope = z.infer<typeof AdminDashboardScopeSchema>;

export const SectionStatusSchema = z.object({
  status: z.enum(["ok", "skipped", "error"]),
  httpStatus: z.number().int().nullable(),
  reason: z.string().nullable(),
});
export type SectionStatus = z.infer<typeof SectionStatusSchema>;

export const DashboardTimingsMsSchema = z.object({
  session: z.number(),
  identity: z.number(),
  fanout: z.number(),
  validate: z.number(),
  total: z.number(),
});
export type DashboardTimingsMs = z.infer<typeof DashboardTimingsMsSchema>;

export const MeProfileSchema = z.looseObject({
  publicId: z.string().min(1),
  role: z.string().min(1),
  email: z.string().nullish(),
  firstName: z.string().nullish(),
  lastName: z.string().nullish(),
  department: z.string().nullish(),
});
export type MeProfile = z.infer<typeof MeProfileSchema>;

export const RoomAttributeSummarySchema = z.looseObject({
  publicId: z.string().min(1),
  code: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  supplementPrice: nullableNumber,
  currency: z.string().nullish(),
  iconKey: z.string().nullish(),
});

export const RoomPhotoSummarySchema = z.looseObject({
  publicId: z.string().min(1),
  roomPublicId: z.string().nullish(),
  photoUrl: z.string().min(1),
  caption: z.string().nullish(),
  displayOrder: nullableNumber,
  isPrimary: z.boolean().nullish(),
  isActive: z.boolean().nullish(),
  photoType: z.string().nullish(),
  fileSize: nullableNumber,
  fileName: z.string().nullish(),
});

export const RoomItemSchema = z.looseObject({
  publicId: z.string().min(1),
  propertyPublicId: z.string().nullish(),
  propertyCode: z.string().nullish(),
  propertyName: z.string().nullish(),
  number: z.union([z.string(), z.number()]).nullish(),
  roomType: z.string().nullish(),
  capacity: nullableNumber,
  price: nullableNumber,
  currency: z.string().nullish(),
  status: z.string().nullish(),
  operationalStatus: z.string().nullish(),
  allowedNextStatuses: z.array(z.string()).nullish(),
  attributes: z.array(RoomAttributeSummarySchema).nullish(),
  photos: z.array(RoomPhotoSummarySchema).nullish(),
  description: z.string().nullish(),
  equipment: z.string().nullish(),
  building: z.string().nullish(),
  wing: z.string().nullish(),
  floor: nullableNumber,
  areaSqm: nullableNumber,
  bedConfiguration: z.string().nullish(),
});

export const ReservationItemSchema = z.looseObject({
  publicId: z.string().min(1),
  checkIn: z.string().nullish(),
  checkOut: z.string().nullish(),
  numberOfGuests: nullableNumber,
  totalPrice: nullableNumber,
  currency: z.string().nullish(),
  status: z.string().nullish(),
  clientPublicId: z.string().nullish(),
  clientName: z.string().nullish(),
  clientEmail: z.string().nullish(),
  roomPublicId: z.string().nullish(),
  roomNumber: z.union([z.string(), z.number()]).nullish(),
  roomType: z.string().nullish(),
  createdAt: z.string().nullish(),
});

export const EventItemSchema = z.looseObject({
  publicId: z.string().min(1),
  name: z.string().nullish(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  eventType: z.string().nullish(),
  startAt: z.string().nullish(),
  endAt: z.string().nullish(),
  capacity: nullableNumber,
  price: nullableNumber,
  currency: z.string().nullish(),
  installationPublicId: z.string().nullish(),
  installationName: z.string().nullish(),
  installationType: z.string().nullish(),
  createdAt: z.string().nullish(),
});

export const FeedbackItemSchema = z.looseObject({
  publicId: z.string().min(1),
  reservationPublicId: z.string().nullish(),
  reservationNumber: z.string().nullish(),
  userPublicId: z.string().nullish(),
  userName: z.string().nullish(),
  userEmail: z.string().nullish(),
  rating: nullableNumber,
  comment: z.string().nullish(),
  replies: z.array(z.unknown()).nullish(),
  replyCount: nullableNumber,
  createdAt: z.string().nullish(),
});

export const UserItemSchema = z.looseObject({
  publicId: z.string().min(1),
  email: z.string().min(1),
  role: z.string().min(1),
  firstName: z.string().nullish(),
  lastName: z.string().nullish(),
  phone: z.string().nullish(),
  address: z.string().nullish(),
  birthDate: z.string().nullish(),
  department: z.string().nullish(),
  enabled: z.boolean().nullish(),
  createdAt: z.string().nullish(),
});

export const LoyaltyAccountItemSchema = z.looseObject({
  publicId: z.string().min(1),
  userPublicId: z.string().nullish(),
  userName: z.string().nullish(),
  userEmail: z.string().nullish(),
  balance: nullableNumber,
  createdAt: z.string().nullish(),
  updatedAt: z.string().nullish(),
});

export const LoyaltyTransactionItemSchema = z.looseObject({
  publicId: z.string().min(1),
  accountPublicId: z.string().nullish(),
  userPublicId: z.string().nullish(),
  userName: z.string().nullish(),
  userEmail: z.string().nullish(),
  type: z.string().nullish(),
  points: nullableNumber,
  reservationPublicId: z.string().nullish(),
  reservationNumber: z.string().nullish(),
  createdAt: z.string().nullish(),
});

export const PropertyItemSchema = z.looseObject({
  publicId: z.string().min(1),
  code: z.string().nullish(),
  name: z.string().nullish(),
  brand: z.string().nullish(),
  timezone: z.string().nullish(),
  currency: z.string().nullish(),
  address: z.string().nullish(),
  countryCode: z.string().nullish(),
  active: z.boolean().nullish(),
});

export const EmployeeTaskItemSchema = z.looseObject({
  publicId: z.string().min(1),
  employeePublicId: z.string().nullish(),
  employeeName: z.string().nullish(),
  employeeEmail: z.string().nullish(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  status: z.string().nullish(),
  note: z.string().nullish(),
  photoUrl: z.string().nullish(),
  createdAt: z.string().nullish(),
  updatedAt: z.string().nullish(),
});

export const EmployeeShiftItemSchema = z.looseObject({
  publicId: z.string().min(1),
  employeePublicId: z.string().nullish(),
  employeeName: z.string().nullish(),
  employeeEmail: z.string().nullish(),
  startAt: z.string().nullish(),
  endAt: z.string().nullish(),
});

export const EmployeeLeaveItemSchema = z.looseObject({
  publicId: z.string().min(1),
  employeePublicId: z.string().nullish(),
  employeeName: z.string().nullish(),
  employeeEmail: z.string().nullish(),
  fromDate: z.string().nullish(),
  toDate: z.string().nullish(),
  status: z.string().nullish(),
  reason: z.string().nullish(),
});

export const AnnouncementItemSchema = z.looseObject({
  publicId: z.string().min(1),
  title: z.string().nullish(),
  content: z.string().nullish(),
  createdByUserPublicId: z.string().nullish(),
  createdByName: z.string().nullish(),
  priority: z.string().nullish(),
  status: z.string().nullish(),
  targetDepartment: z.string().nullish(),
  targetRole: z.string().nullish(),
  createdAt: z.string().nullish(),
  updatedAt: z.string().nullish(),
});

export function paginatedOrArraySchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.union([
    z.array(itemSchema),
    z.looseObject({
      content: z.array(itemSchema),
    }),
  ]);
}

export type SliceParseResult<T> =
  | { ok: true; items: T[] }
  | { ok: false; reason: "SCHEMA_VALIDATION_FAILED" };

/**
 * Validates an upstream Spring Boot JSON payload that is either a bare array
 * (e.g. `/api/auth/users`, `/api/properties`) or a Spring `Page<T>` envelope
 * (`{ content: [...] }`). Fails cleanly with zero fabricated defaults.
 */
export function parseSliceList<T extends z.ZodTypeAny>(
  itemSchema: T,
  rawJson: unknown,
): SliceParseResult<z.infer<T>> {
  const schema = paginatedOrArraySchema(itemSchema);
  const parsed = schema.safeParse(rawJson);
  if (!parsed.success) {
    return { ok: false, reason: "SCHEMA_VALIDATION_FAILED" };
  }
  const items = Array.isArray(parsed.data) ? parsed.data : parsed.data.content;
  return { ok: true, items };
}

export interface AdminDashboardSections {
  reservations: SectionStatus;
  rooms: SectionStatus;
  events: SectionStatus;
  feedback: SectionStatus;
  users: SectionStatus;
  loyaltyAccounts: SectionStatus;
  loyaltyTransactions: SectionStatus;
  properties: SectionStatus;
}

export interface AdminDashboardData {
  reservations: Array<z.infer<typeof ReservationItemSchema>>;
  rooms: Array<z.infer<typeof RoomItemSchema>>;
  events: Array<z.infer<typeof EventItemSchema>>;
  feedback: Array<z.infer<typeof FeedbackItemSchema>>;
  users: Array<z.infer<typeof UserItemSchema>>;
  loyaltyAccounts: Array<z.infer<typeof LoyaltyAccountItemSchema>>;
  loyaltyTransactions: Array<z.infer<typeof LoyaltyTransactionItemSchema>>;
  properties: Array<z.infer<typeof PropertyItemSchema>>;
}

export interface AdminDashboardPayload {
  scope: AdminDashboardScope;
  role: string;
  propertyId: string | null;
  generatedAt: string;
  timingsMs: DashboardTimingsMs;
  sections: AdminDashboardSections;
  data: AdminDashboardData;
}

export interface StaffDashboardSections {
  rooms: SectionStatus;
  reservations: SectionStatus;
  tasks: SectionStatus;
  shifts: SectionStatus;
  leaveRequests: SectionStatus;
  announcements: SectionStatus;
  properties: SectionStatus;
}

export interface StaffDashboardData {
  rooms: Array<z.infer<typeof RoomItemSchema>>;
  reservations: Array<z.infer<typeof ReservationItemSchema>>;
  tasks: Array<z.infer<typeof EmployeeTaskItemSchema>>;
  shifts: Array<z.infer<typeof EmployeeShiftItemSchema>>;
  leaveRequests: Array<z.infer<typeof EmployeeLeaveItemSchema>>;
  announcements: Array<z.infer<typeof AnnouncementItemSchema>>;
  properties: Array<z.infer<typeof PropertyItemSchema>>;
}

export interface StaffDashboardPayload {
  role: string;
  propertyId: string | null;
  generatedAt: string;
  timingsMs: DashboardTimingsMs;
  sections: StaffDashboardSections;
  data: StaffDashboardData;
}
