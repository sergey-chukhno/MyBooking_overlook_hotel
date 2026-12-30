// API configuration and utility functions for Next.js BFF (/api/bff) integration
import { getCsrfToken, setCsrfToken } from "@/lib/csrf-memory"
import { getActivePropertyId, setActivePropertyId } from "@/lib/property-memory"
import type { UserRole } from "@/lib/rbac"
import type {
  AdminDashboardPayload,
  AdminDashboardScope,
  StaffDashboardPayload,
} from "@/lib/bff/dashboard-schemas"

export const API_BASE_URL = "/api/bff"
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])

// Enhanced API response types matching Spring Boot structure
export interface ApiResponse<T> {
  data?: T
  message?: string
  success?: boolean
  timestamp?: string
  status?: number
  error?: string
  path?: string
}

export interface PaginatedResponse<T> {
  content: T[]
  totalElements: number
  totalPages: number
  number?: number
  size?: number
  currentPage?: number
  pageSize?: number
  first: boolean
  last: boolean
  numberOfElements: number
  empty: boolean
  pageable: {
    pageNumber: number
    pageSize: number
    sort: {
      sorted: boolean
      unsorted: boolean
      empty: boolean
    }
    offset: number
    paged: boolean
    unpaged: boolean
  }
  sort: {
    sorted: boolean
    unsorted: boolean
    empty: boolean
  }
}

// Enhanced error handling for Spring Boot responses
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public response?: any,
    public timestamp?: string,
    public path?: string
  ) {
    super(message)
    this.name = "ApiError"
  }
}

// Enhanced API client with better error handling
class ApiClient {
  private baseURL: string

  constructor(baseURL: string) {
    this.baseURL = baseURL
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseURL}${endpoint}`
    const method = (options.method ?? "GET").toUpperCase()
    const csrfToken = MUTATING_METHODS.has(method) ? getCsrfToken() : null
    const activePropertyId = getActivePropertyId()

    const config: RequestInit = {
      ...options,
      method,
      credentials: "include",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        ...(activePropertyId ? { "X-Property-Id": activePropertyId } : {}),
        ...options.headers,
      },
    }

    try {
      const response = await fetch(url, config)

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        if (response.status === 401) {
          setCsrfToken(null)
          setActivePropertyId(null)
        }

        throw new ApiError(
          errorData.message || errorData.code || `HTTP error! status: ${response.status}`,
          response.status,
          errorData,
          errorData.timestamp,
          errorData.path
        )
      }

      if (response.status === 204) {
        return undefined as T
      }

      const text = await response.text()
      if (!text) {
        return undefined as T
      }
      return JSON.parse(text) as T
    } catch (error) {
      if (error instanceof ApiError) {
        throw error
      }
      throw new ApiError("Network error occurred", 0, error)
    }
  }

  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: "GET" })
  }

  async post<T>(endpoint: string, data?: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: "POST",
      body: data ? JSON.stringify(data) : undefined,
    })
  }

  async put<T>(endpoint: string, data?: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: "PUT",
      body: data ? JSON.stringify(data) : undefined,
    })
  }

  async patch<T>(endpoint: string, data?: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: "PATCH",
      body: data ? JSON.stringify(data) : undefined,
    })
  }

  async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: "DELETE" })
  }
}

// Create API client instance
export const apiClient = new ApiClient(API_BASE_URL)

// API endpoints configuration matching Spring Boot backend
export const API_ENDPOINTS = {
  // Authentication (BFF-backed; login/register/logout are handled via /api/auth/*)
  AUTH: {
    ME: "/auth/me",
    PROFILE: "/auth/profile",
    NOTIFICATION_PREFERENCES: "/auth/notification-preferences",
  },

      // Admin User Management
      ADMIN_USERS: {
        ALL: "/auth/users",
        GET: (id: string) => `/auth/users/${id}`,
        CREATE: "/auth/users",
        UPDATE: (id: string) => `/auth/users/${id}`,
        DELETE: (id: string) => `/auth/users/${id}`,
        BY_ROLE: (role: string) => `/auth/users/role/${role}`,
  },

  // Rooms
  ROOMS: {
    LIST: "/rooms",
    GET: (id: string) => `/rooms/${id}`,
    AVAILABILITY: (id: string) => `/rooms/${id}/availability`,
    SEARCH: "/rooms",
  },

  // Admin Room Management
  ADMIN_ROOMS: {
    ALL: "/rooms",
    GET: (id: string) => `/rooms/${id}`,
    CREATE: "/rooms",
    UPDATE: (id: string) => `/rooms/${id}`,
    DELETE: (id: string) => `/rooms/${id}`,
    SEARCH: "/rooms",
  },

  // Room Photo Management (P4-W4-T04 / V20)
  ROOM_PHOTOS: {
    LIST: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}/photos`,
    ADD: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}/photos`,
    UPDATE: (roomId: string, photoId: string) =>
      `/rooms/${encodeURIComponent(roomId)}/photos/${encodeURIComponent(photoId)}`,
    REORDER: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}/photos/reorder`,
    DELETE: (roomId: string, photoId: string) =>
      `/rooms/${encodeURIComponent(roomId)}/photos/${encodeURIComponent(photoId)}`,
  },

  // Reservations - Client
  CLIENT_RESERVATIONS: {
    CREATE: "/client/reservations",
    MY: "/client/reservations/my",
    GET: (id: string) => `/client/reservations/${id}`,
    SEARCH: "/client/reservations/search",
    CANCEL: (id: string) => `/client/reservations/${id}`,
  },

  // Reservations - Admin
  ADMIN_RESERVATIONS: {
    ALL: "/admin/reservations",
    GET: (id: string) => `/admin/reservations/${id}`,
    SEARCH: "/admin/reservations",
    UPDATE: (id: string) => `/admin/reservations/${id}`,
    DELETE: (id: string) => `/admin/reservations/${id}`,
  },


  // Events - Public
  EVENTS: {
    LIST: "/events",
    GET: (id: string) => `/events/${id}`,
    SEARCH: "/events/search",
  },

  // Events - Admin
  ADMIN_EVENTS: {
    ALL: "/admin/events",
    GET: (id: string) => `/admin/events/${id}`,
    CREATE: "/admin/events",
    UPDATE: (id: string) => `/admin/events/${id}`,
    DELETE: (id: string) => `/admin/events/${id}`,
    STATISTICS: "/admin/events/statistics",
  },

  // Installations
  INSTALLATIONS: {
    ALL: "/installations",
    GET: (id: string) => `/installations/${id}`,
  },

  // Event Bookings
  EVENT_BOOKINGS: {
    CREATE: "/event-bookings",
    MY: "/event-bookings/my",
    GET: (id: string) => `/event-bookings/${id}`,
    CANCEL: (id: string) => `/event-bookings/${id}/cancel`,
  },

  // Admin Event Bookings (served by EventBookingController under /api/event-bookings)
  ADMIN_EVENT_BOOKINGS: {
    ALL: "/event-bookings",
    GET: (id: string) => `/event-bookings/admin/${id}`,
    SEARCH: "/event-bookings",
    UPDATE: (id: string) => `/event-bookings/${id}/status`,
  },

  // Feedback
  FEEDBACK: {
    CREATE: "/feedback",
    MY: "/feedback/my",
    GET: (id: string) => `/feedback/${id}`,
    UPDATE: (id: string) => `/feedback/${id}`,
    DELETE: (id: string) => `/feedback/${id}`,
  },

  // Admin Feedback
  ADMIN_FEEDBACK: {
    ALL: "/admin/feedback",
    GET: (id: string) => `/admin/feedback/${id}`,
    SEARCH: "/admin/feedback/search",
    STATISTICS: "/admin/feedback/statistics",
    REPLY: (id: string) => `/feedback-replies/feedback/${id}`,
  },

  // Loyalty
  LOYALTY: {
    ACCOUNT: "/loyalty/account",
    TRANSACTIONS: "/loyalty/transactions",
    REDEEM: "/loyalty/redeem",
    STATISTICS: "/admin/loyalty/statistics",
  },

  // Admin Loyalty
  ADMIN_LOYALTY: {
    ACCOUNTS: "/admin/loyalty/accounts",
    ACCOUNT: (id: string) => `/admin/loyalty/accounts/${id}`,
    ACCOUNT_BY_USER: (userId: string) => `/admin/loyalty/accounts/user/${userId}`,
    TRANSACTIONS: "/admin/loyalty/transactions",
    STATISTICS: "/admin/loyalty/statistics",
  },

  // Employee Dashboard APIs
  EMPLOYEE: {
    PROFILE: "/employee/profile",
    TASKS: "/employee/tasks",
    TASK_UPDATE: (id: string) => `/employee/tasks/${id}`,
    LEAVE_REQUESTS: "/employee/leave-requests",
    LEAVE_REQUEST_CREATE: "/employee/leave-requests",
    TRAININGS: "/employee/trainings",
    TRAINING_UPDATE: (id: string) => `/employee/trainings/${id}/status`,
    SHIFTS: "/employee/shifts",
  },

  // Admin Employees
  ADMIN_EMPLOYEES: {
    ALL: "/admin/employees",
    GET: (id: string) => `/admin/employees/${id}`,
    CREATE: "/admin/employees",
    UPDATE: (id: string) => `/admin/employees/${id}`,
    DELETE: (id: string) => `/admin/employees/${id}`,
    SEARCH: "/admin/employees",
    TASKS: "/admin/employees/tasks",
    TASK_BY_ID: (id: string) => `/admin/employees/tasks/${id}`,
    EMPLOYEE_TASKS: (employeeId: string) => `/admin/employees/${employeeId}/tasks`,
    SHIFTS: "/admin/employees/shifts",
    TRAININGS: "/admin/employees/trainings",
    TRAINING_ASSIGN: "/admin/employees/trainings/assign",
    TRAINING: "/admin/employees/trainings",
    LEAVE: "/admin/employees/leave-requests",
    STATISTICS: "/admin/employees/statistics",
  },

  // Analytics
  ANALYTICS: {
    DASHBOARD: "/admin/analytics/dashboard",
    REVENUE: "/admin/analytics/revenue",
    REVENUE_TRENDS: "/admin/analytics/revenue/trends",
    OCCUPANCY: "/admin/analytics/occupancy",
    CUSTOMERS: "/admin/analytics/customers",
    EMPLOYEE_PERFORMANCE: "/admin/analytics/employees/performance",
    EMPLOYEE_PRODUCTIVITY: "/admin/analytics/employees/productivity",
    KPIS: "/admin/analytics/kpis",
    SYSTEM_PERFORMANCE: "/admin/analytics/system-performance",
  },

  // Announcements (AnnouncementController serves both staff read and admin CRUD under /api/announcements)
  ANNOUNCEMENTS: {
    LIST: "/announcements",
    GET: (id: string) => `/announcements/${id}`,
    REPLIES: (id: string) => `/announcements/${id}/replies`,
  },

  // Admin Announcements
  ADMIN_ANNOUNCEMENTS: {
    ALL: "/announcements",
    CREATE: "/announcements",
    GET: (id: string) => `/announcements/${id}`,
    UPDATE: (id: string) => `/announcements/${id}`,
    ARCHIVE: (id: string) => `/announcements/${id}/archive`,
  },
} as const

// ==================== UUIDv7 TYPE DEFINITIONS ====================

export type EntityId = string

// User interface (UUIDv7 publicId)
export interface User {
  publicId: string
  id?: string
  firstName: string
  lastName: string
  email: string
  phone: string
  address: string
  birthDate: string // LocalDate from backend
  dateOfBirth?: string
  city?: string
  country?: string
  postalCode?: string
  role: UserRole
  department?: string
  createdAt: string
  updatedAt: string
}

// 7-state hospitality operational room status machine (P4-W4-T02)
export type OperationalRoomStatus = "VD" | "VC" | "INS" | "OC" | "OD" | "OOO" | "OOS"

const OPERATIONAL_STATUS_SET = new Set<string>(["VD", "VC", "INS", "OC", "OD", "OOO", "OOS"])

export function resolveOperationalStatus(room: {
  operationalStatus?: string | null
  status?: string | null
}): OperationalRoomStatus {
  const op = (room.operationalStatus ?? "").trim().toUpperCase()
  if (OPERATIONAL_STATUS_SET.has(op)) {
    return op as OperationalRoomStatus
  }
  const coarse = (room.status ?? "").trim().toUpperCase()
  if (coarse === "OCCUPIED") return "OC"
  if (coarse === "OUT_OF_SERVICE") return "OOO"
  return "INS"
}

export interface RoomStatusHistoryItem {
  roomPublicId: string
  propertyPublicId?: string | null
  previousStatus: "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE"
  newStatus: "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE"
  previousOperationalStatus?: OperationalRoomStatus | null
  newOperationalStatus?: OperationalRoomStatus | null
  reason?: string | null
  notes?: string | null
  automatic: boolean
  updatedByPublicId?: string | null
  updatedByName?: string | null
  updatedByEmail?: string | null
  updatedAt: string
}

export interface NightAuditRolloverResponse {
  propertyPublicId?: string | null
  transitionedCount: number
  reason: string
}

// ==================== ABS ATTRIBUTES, CONNECTIONS & VIRTUAL SUITES (P4-W4-T03) ====================

export type RoomAttributeCategory =
  | "VIEW"
  | "BEDDING"
  | "OUTDOOR"
  | "ACCESSIBILITY"
  | "WELLNESS"
  | "FAMILY"
  | "WORKSPACE"

export type RoomConnectionType =
  | "INTERIOR_DOOR"
  | "ADJACENT_BALCONY"
  | "SHARED_FOYER"

export interface RoomAttributeSummary {
  publicId: string
  code: string
  name: string
  category: RoomAttributeCategory
  supplementPrice: number
  currency: string
  iconKey?: string | null
}

export interface RoomAttribute extends RoomAttributeSummary {
  active: boolean
  createdAt?: string
  updatedAt?: string
}

export interface RoomAttributeRequest {
  code: string
  name: string
  category: RoomAttributeCategory
  supplementPrice: number
  currency: string
  iconKey?: string | null
  active?: boolean
}

export interface RoomConnection {
  targetRoomPublicId: string
  targetRoomNumber: string
  targetRoomType: "SINGLE" | "DOUBLE" | "DELUXE" | "FAMILY"
  building?: string | null
  wing?: string | null
  floor?: number | null
  capacity: number
  price: number
  currency: string
  connectionType: RoomConnectionType
}

export interface VirtualSuiteComponent {
  roomPublicId: string
  number: string
  roomType: "SINGLE" | "DOUBLE" | "DELUXE" | "FAMILY"
  building?: string | null
  wing?: string | null
  floor?: number | null
  capacity: number
  price: number
  currency: string
  status: "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE"
}

export interface VirtualSuite {
  publicId: string
  propertyPublicId?: string | null
  propertyCode?: string | null
  propertyName?: string | null
  code: string
  name: string
  description?: string | null
  price: number
  currency: string
  capacity: number
  active: boolean
  available?: boolean | null
  components: VirtualSuiteComponent[]
  createdAt?: string
  updatedAt?: string
}

export interface VirtualSuiteSummary {
  publicId: string
  code: string
  name: string
  price: number
  currency: string
  capacity: number
  active: boolean
}

export interface VirtualSuiteRequest {
  propertyPublicId?: string | null
  code: string
  name: string
  description?: string | null
  price: number
  currency: string
  capacity: number
  active?: boolean
  componentRoomPublicIds: string[]
}

// ==================== RICH ROOM MEDIA GALLERY TYPES (P4-W4-T04 / V20) ====================

export type RoomPhotoType =
  | "STANDARD"
  | "EXTERIOR"
  | "BATHROOM"
  | "VIEW"
  | "AMENITY"
  | "FLOORPLAN_2D"
  | "PANORAMA_360"
  | "MODEL_3D_GLB"

export const ROOM_PHOTO_TYPES: readonly RoomPhotoType[] = Object.freeze([
  "STANDARD",
  "EXTERIOR",
  "BATHROOM",
  "VIEW",
  "AMENITY",
  "FLOORPLAN_2D",
  "PANORAMA_360",
  "MODEL_3D_GLB",
])

export const ROOM_PHOTO_TYPE_LABELS: Record<string, string> = {
  STANDARD: "Suite",
  EXTERIOR: "Exterior",
  BATHROOM: "Bathroom",
  VIEW: "View",
  AMENITY: "Amenity",
  FLOORPLAN_2D: "Floorplan 2D",
  PANORAMA_360: "360° Panorama",
  MODEL_3D_GLB: "3D Model (GLB)",
}

// Room interface (UUIDv7 publicId, P4-W4-T01 multi-property hierarchy, P4-W4-T02 7-state ops, P4-W4-T03 ABS, P4-W4-T04 media)
export interface Room {
  publicId: string
  id?: string
  propertyPublicId?: string
  propertyCode?: string
  propertyName?: string
  number: string
  roomType: "SINGLE" | "DOUBLE" | "DELUXE" | "FAMILY"
  capacity: number
  price: number
  currency: string
  status: "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE"
  operationalStatus?: OperationalRoomStatus | null
  allowedNextStatuses?: OperationalRoomStatus[] | null
  attributes?: RoomAttributeSummary[] | null
  photos?: RoomPhoto[] | null
  description?: string
  equipment?: string
  building?: string | null
  wing?: string | null
  floor?: number | null
  areaSqm?: number | null
  bedConfiguration?: string | null
  createdAt: string
  updatedAt: string
}

// Room Photo interface
export interface RoomPhoto {
  publicId: string
  id?: string
  photoUrl: string
  caption?: string | null
  roomPublicId: string
  roomId?: string
  displayOrder: number
  isPrimary: boolean
  isActive: boolean
  photoType?: RoomPhotoType | string | null
  fileSize?: number | null
  fileName?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface RoomPhotoCreateRequest {
  photoUrl: string
  caption?: string | null
  photoType?: RoomPhotoType
  isPrimary?: boolean
  isActive?: boolean
}

export interface RoomPhotoUpdateRequest {
  photoUrl?: string
  caption?: string | null
  photoType?: RoomPhotoType
  isPrimary?: boolean
  isActive?: boolean
}

export interface RoomPhotoReorderRequest {
  orderedPhotoPublicIds: string[]
}

// Create Room Request interface
export interface CreateRoomRequest {
  propertyPublicId?: string
  number: string
  roomType: "SINGLE" | "DOUBLE" | "DELUXE" | "FAMILY"
  capacity: number
  price: number
  currency: string
  description?: string
  building?: string
  wing?: string
  floor?: number
  areaSqm?: number
  bedConfiguration?: string
}

// Update Room Request interface (narrow RoomUpdateRequestDto — no id/publicId/propertyPublicId)
export interface UpdateRoomRequest {
  number: string
  roomType: "SINGLE" | "DOUBLE" | "DELUXE" | "FAMILY"
  capacity: number
  price: number
  currency: string
  status: "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE"
  description?: string
  building?: string | null
  wing?: string | null
  floor?: number | null
  areaSqm?: number | null
  bedConfiguration?: string | null
}

// Add Room Photo Request interface
export interface AddRoomPhotoRequest {
  photoUrl: string
  caption?: string
  isPrimary?: boolean
}

// Reservation interfaces (UUIDv7)
export interface Reservation {
  publicId: string
  id?: string
  checkIn: string
  checkOut: string
  checkInDate?: string
  checkOutDate?: string
  numberOfGuests: number
  totalPrice: number
  currency: string
  status: "CONFIRMED" | "CANCELLED"
  clientPublicId: string
  clientId?: string
  clientName: string
  clientEmail: string
  roomPublicId: string
  roomId?: string
  roomNumber: string
  roomType: "SINGLE" | "DOUBLE" | "DELUXE" | "FAMILY"
  pointsUsed?: number
  pointsDiscount?: number
  createdAt: string
  updatedAt: string
}

// Create Reservation Request interface
export interface CreateReservationRequest {
  roomPublicId?: string
  roomId?: string
  checkIn: string
  checkOut: string
  numberOfGuests: number
  pointsUsed?: number
  currency?: string
}

// Update Reservation Request interface
export interface UpdateReservationRequest {
  checkIn?: string
  checkOut?: string
  numberOfGuests?: number
  status?: "CONFIRMED" | "CANCELLED"
}

// Event interfaces (UUIDv7)
export interface Event {
  publicId: string
  id?: string
  name?: string
  title?: string
  description?: string
  eventType: "SPA" | "CONFERENCE" | "YOGA_CLASS" | "FITNESS" | "WEDDING" | "WORKSHOP" | "MEETING" | "TRAINING" | "SOCIAL"
  startAt?: string
  endAt?: string
  capacity?: number
  maxCapacity?: number
  price: number
  currency: string
  isActive?: boolean
  installationPublicId?: string
  installationId?: string
  installationName?: string
  installationType?: string
  createdAt: string
  updatedAt: string
}

// Create Event Request interface
export interface CreateEventRequest {
  name: string
  description?: string
  eventType: "SPA" | "CONFERENCE" | "YOGA_CLASS" | "FITNESS" | "WEDDING"
  startAt: string
  endAt: string
  capacity: number
  price: number
  currency: string
  installationPublicId?: string
  installationId?: string
}

// Event Search Criteria interface
export interface EventSearchCriteria {
  name?: string
  eventType?: "SPA" | "CONFERENCE" | "YOGA_CLASS" | "FITNESS" | "WEDDING"
  installationPublicId?: string
  installationId?: string
  minPrice?: number
  maxPrice?: number
  minCapacity?: number
  page?: number
  size?: number
}

// Update Event Request interface
export interface UpdateEventRequest {
  name?: string
  description?: string
  eventType?: "SPA" | "CONFERENCE" | "YOGA_CLASS" | "FITNESS" | "WEDDING"
  startAt?: string
  endAt?: string
  capacity?: number
  price?: number
  currency?: string
  installationPublicId?: string
  installationId?: string
}

// Installation interfaces (UUIDv7)
export interface Installation {
  publicId: string
  id?: string
  name: string
  description?: string
  installationType: "SPA_ROOM" | "CONFERENCE_ROOM" | "GYM" | "POOL" | "TENNIS_COURT" | "WEDDING_ROOM"
  capacity: number
  hourlyRate: number
  currency: string
  equipment?: string
  createdAt: string
  updatedAt: string
}

// Employee interfaces (distinct employeePublicId & userPublicId)
export interface Employee {
  employeePublicId: string
  userPublicId: string
  userId?: string
  email: string
  firstName: string
  lastName: string
  status: "ACTIVE" | "INACTIVE"
  jobTitle: string
  department?: string
  createdAt: string
  updatedAt: string
}

// Create Employee Request interface
export interface CreateEmployeeRequest {
  userPublicId: string
  jobTitle: string
  department?: string
}

// Update Employee Request interface
export interface UpdateEmployeeRequest {
  jobTitle?: string
  status?: "ACTIVE" | "INACTIVE"
  department?: string
}

// Event Booking interface (UUIDv7)
export interface EventBooking {
  publicId: string
  id?: string
  eventPublicId: string
  eventId?: string
  eventTitle: string
  clientPublicId: string
  clientId?: string
  clientName: string
  clientEmail: string
  bookingDate: string
  numberOfAttendees: number
  totalPrice: number
  currency: string
  status: "CONFIRMED" | "CANCELLED"
  createdAt: string
  updatedAt: string
}

// Feedback interface (UUIDv7)
export interface Feedback {
  publicId: string
  id?: string
  reservationPublicId: string
  reservationId?: string
  reservationNumber: string
  reservation?: { roomNumber?: string }
  userPublicId?: string
  userId?: string
  userName: string
  userEmail?: string
  rating: number
  comment?: string
  createdAt: string
  updatedAt: string
  replies?: FeedbackReply[]
  replyCount?: number
}

export type FeedbackResponse = Feedback

// Feedback Reply interface (UUIDv7)
export interface FeedbackReply {
  publicId: string
  id?: string
  feedbackPublicId: string
  feedbackId?: string
  adminUserPublicId: string
  adminUserId?: string
  adminUserName: string
  adminUserEmail: string
  message: string
  createdAt: string
  updatedAt: string
}

// Loyalty Account interface (UUIDv7)
export interface LoyaltyAccount {
  publicId: string
  id?: string
  userPublicId: string
  userId?: string
  userName: string
  userEmail: string
  balance: number
  createdAt: string
  updatedAt: string
}

// Loyalty Transaction interface (UUIDv7)
export interface LoyaltyTransaction {
  publicId: string
  id?: string
  accountPublicId: string
  accountId?: string
  userPublicId: string
  userId?: string
  userName: string
  userEmail: string
  type: "EARN" | "REDEEM" | "REFUND" | "CLAWBACK"
  points: number
  reservationPublicId?: string
  reservationId?: string
  reservationNumber?: string
  createdAt: string
}

// Task interface (UUIDv7)
export interface Task {
  publicId: string
  id?: string
  title: string
  description: string
  priority: "LOW" | "MEDIUM" | "HIGH"
  status: "TODO" | "IN_PROGRESS" | "DONE"
  employeePublicId: string
  assignedTo?: string
  assignedToName: string
  dueDate: string
  createdAt: string
  updatedAt: string
}

// Shift interface (UUIDv7)
export interface Shift {
  publicId: string
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  employeeEmail: string
  startAt: string
  endAt: string
}

// Leave Request interface (UUIDv7)
export interface LeaveRequest {
  publicId: string
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  employeeEmail?: string
  employee?: { firstName?: string; lastName?: string; email?: string }
  startDate: string
  endDate: string
  fromDate?: string
  toDate?: string
  reason: string
  status: "PENDING" | "APPROVED" | "REJECTED"
  createdAt: string
  updatedAt: string
}

// Training interface (UUIDv7)
export interface Training {
  publicId: string
  id?: string
  title: string
  description: string
  duration: number
  startDate: string
  endDate: string
  maxParticipants: number
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"
  createdAt: string
  updatedAt: string
}

// Employee Training interface (Tier B composite (employeePublicId, trainingPublicId))
export interface EmployeeTraining {
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  employeeEmail?: string
  trainingPublicId: string
  trainingId?: string
  trainingTitle: string
  status: "ASSIGNED" | "IN_PROGRESS" | "COMPLETED"
  completionDate?: string
  createdAt: string
  updatedAt: string
}

// Employee Task interface (UUIDv7)
export interface EmployeeTask {
  publicId: string
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  employeeEmail: string
  assignedToName?: string
  priority?: "LOW" | "MEDIUM" | "HIGH"
  dueDate?: string
  title: string
  description: string
  status: "TODO" | "IN_PROGRESS" | "DONE"
  note?: string
  photoUrl?: string
  createdAt: string
  updatedAt: string
}

// Employee Shift interface (UUIDv7)
export interface EmployeeShift {
  publicId: string
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  employeeEmail: string
  startAt: string
  endAt: string
}

// Admin Shift Management interfaces (UUIDv7)
export interface AdminShift {
  publicId: string
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  employeeEmail: string
  startAt: string
  endAt: string
}

export interface CreateShiftRequest {
  employeePublicId: string
  employeeId?: string
  startAt: string
  endAt: string
}

export interface UpdateShiftRequest {
  startAt: string
  endAt: string
}

// Employee Leave Request interface (UUIDv7)
export interface EmployeeLeaveRequest {
  publicId: string
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  fromDate: string
  toDate: string
  reason: string
  status: "PENDING" | "APPROVED" | "REJECTED"
  createdAt: string
  updatedAt: string
}

// Employee Training Assignment interface (UUIDv7)
export interface EmployeeTrainingAssignment {
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  employeeEmail: string
  trainingPublicId: string
  trainingId?: string
  trainingTitle: string
  trainingDescription?: string
  trainingStartDate?: string
  trainingEndDate?: string
  startDate?: string
  endDate?: string
  status: "ASSIGNED" | "IN_PROGRESS" | "COMPLETED"
  assignedAt: string
  assignedDate?: string
  completedAt?: string
  note?: string
  createdAt?: string
  updatedAt?: string
}

// Announcement interface (UUIDv7 — matches AnnouncementResponseDto)
export interface Announcement {
  publicId: string
  id?: string
  title: string
  content: string
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"
  status?: "ACTIVE" | "ARCHIVED"
  targetRole?: string
  targetDepartment?: string
  createdByUserPublicId?: string
  createdByName?: string
  isActive?: boolean
  createdAt: string
  updatedAt: string
}

export interface AnnouncementReply {
  publicId: string
  announcementPublicId: string
  userPublicId: string
  authorName: string
  message: string
  createdAt: string
}

// Admin Task Management interfaces (UUIDv7)
export interface AdminTask {
  publicId: string
  id?: string
  employeePublicId: string
  employeeId?: string
  employeeName: string
  employeeEmail: string
  title: string
  description: string
  status: "TODO" | "IN_PROGRESS" | "DONE"
  priority: "LOW" | "MEDIUM" | "HIGH"
  note?: string
  photoUrl?: string
  createdAt: string
  updatedAt: string
}

export interface CreateTaskRequest {
  employeePublicId: string
  employeeId?: string
  title: string
  description: string
  priority?: "LOW" | "MEDIUM" | "HIGH"
}

export interface UpdateTaskRequest {
  status: "TODO" | "IN_PROGRESS" | "DONE"
  note?: string
  photoUrl?: string
}

// ==================== REQUEST/RESPONSE DTOS ====================

export interface CreateEventBookingRequest {
  eventPublicId: string
  eventId?: string
  bookingDate: string
  numberOfAttendees: number
}

export interface CreateFeedbackRequest {
  reservationPublicId: string
  reservationId?: string
  rating: number
  comment?: string
}

export interface CreateFeedbackReplyRequest {
  message: string
}

export interface RedeemPointsRequest {
  points: number
  reason?: string
  description?: string
}

export interface CreateLeaveRequestRequest {
  startDate?: string
  endDate?: string
  fromDate?: string
  toDate?: string
  reason: string
}

export interface UpdateTrainingStatusRequest {
  status: "ASSIGNED" | "IN_PROGRESS" | "COMPLETED"
  note?: string
}

// Employee Training Assignment Request (UUIDv7)
export interface EmployeeTrainingCreateRequest {
  employeePublicId: string
  employeeId?: string
  trainingPublicId: string
  trainingId?: string
}

// Employee Dashboard Data interfaces
export interface EmployeeStats {
  shiftsThisWeek: number
  pendingTasks: number
  trainingStatus: "NONE" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED"
  leaveBalance: number
  totalShifts: number
  completedTasks: number
  pendingLeaveRequests: number
}

export interface TodayTask {
  publicId: string
  id?: string
  title: string
  description: string
  priority: "LOW" | "MEDIUM" | "HIGH"
  status: "TODO" | "IN_PROGRESS" | "DONE"
  dueDate: string
  canReply: boolean
}

export interface CalendarEvent {
  id: string
  title: string
  type: "shift" | "task" | "training"
  startTime: string
  endTime: string
  description?: string
  location?: string
  assignedBy?: string
  status?: "pending" | "completed" | "in-progress"
  canReply?: boolean
  replies?: TaskReply[]
  date?: string
  startDate?: string
  endDate?: string
}

export interface TaskReply {
  publicId?: string
  id: string
  message: string
  content?: string
  attachments?: Array<{ id?: string; name?: string; url?: string }>
  createdAt: string
  employeeName: string
}

// ==================== ANALYTICS DTOS ====================

export interface DashboardData {
  revenueSummary: Record<string, any>
  occupancySummary: Record<string, any>
  customerInsights: Record<string, any>
  employeePerformance: Record<string, any>
  operationalKPIs: Record<string, any>
  systemPerformance: Record<string, any>
}

export interface RevenueAnalytics {
  roomRevenue: number
  eventRevenue: number
  totalRevenue: number
  revenueByService: Record<string, number>
  avgRevenuePerCustomer: number
}

export interface OccupancyMetrics {
  roomOccupancyRate: number
  occupiedRoomNights: number
  totalRoomNights: number
  installationUtilizationRate: number
  usedInstallations: number
  totalInstallations: number
}

export interface CustomerInsights {
  totalCustomers: number
  activeLoyaltyUsers: number
  loyaltyEngagementRate: number
  customerFeedback: Record<string, any>
}

export interface EmployeePerformance {
  taskMetrics: Record<string, any>
  trainingMetrics: Record<string, any>
  leaveMetrics: Record<string, any>
}

export interface EmployeeProductivity {
  totalEmployees: number
  activeEmployees: number
  activeEmployeeRate: number
  taskProductivity: Record<string, any>
}

export interface OperationalKPIs {
  totalRooms: number
  totalInstallations: number
  totalEmployees: number
  totalCustomers: number
  serviceMetrics: Record<string, any>
  resourceUtilization: Record<string, any>
}

export interface SystemPerformance {
  bookingSuccessRate: number
  responseMetrics: Record<string, any>
  healthIndicators: Record<string, any>
}

// ==================== AUTHENTICATION API ====================

export interface NotificationPreferenceItem {
  userPublicId?: string
  notificationType: string
  emailEnabled: boolean
  smsEnabled: boolean
  pushEnabled: boolean
  isActive?: boolean
}

export const authApi = {
  // Get authenticated user profile via BFF
  getMe: async (): Promise<User> => {
    return apiClient.get<User>(API_ENDPOINTS.AUTH.ME)
  },

  // Get user profile
  getProfile: async (): Promise<User> => {
    return apiClient.get<User>(API_ENDPOINTS.AUTH.PROFILE)
  },

  // Update user profile
  updateProfile: async (profileData: Partial<User>): Promise<User> => {
    return apiClient.put<User>(API_ENDPOINTS.AUTH.PROFILE, profileData)
  },

  // Get caller notification preferences
  getNotificationPreferences: async (): Promise<NotificationPreferenceItem[]> => {
    return apiClient.get<NotificationPreferenceItem[]>(API_ENDPOINTS.AUTH.NOTIFICATION_PREFERENCES)
  },

  // Update notification preference (matches NotificationPreferenceUpdateDto)
  updateNotificationPreferences: async (preference: {
    notificationType: string
    emailEnabled: boolean
    smsEnabled: boolean
    pushEnabled: boolean
  }): Promise<NotificationPreferenceItem> => {
    return apiClient.put<NotificationPreferenceItem>(API_ENDPOINTS.AUTH.NOTIFICATION_PREFERENCES, preference)
  },

  // Get all users (Admin only)
  getAllUsers: async (): Promise<User[]> => {
    return apiClient.get<User[]>(API_ENDPOINTS.ADMIN_USERS.ALL)
  },

  // Get users by role (Admin only)
  getUsersByRole: async (role: string): Promise<User[]> => {
    return apiClient.get<User[]>(`${API_ENDPOINTS.ADMIN_USERS.ALL}/role/${role}`)
  },
}

// ==================== EMPLOYEE API SERVICE FUNCTIONS ====================

// Employee Profile API
export const employeeApi = {
  // Get employee profile
  getProfile: async (): Promise<Employee> => {
    return apiClient.get<Employee>(API_ENDPOINTS.EMPLOYEE.PROFILE)
  },

  // Get employee tasks
  getTasks: async (status?: "TODO" | "IN_PROGRESS" | "DONE"): Promise<PaginatedResponse<EmployeeTask>> => {
    const params = status ? `?status=${status}` : ""
    return apiClient.get<PaginatedResponse<EmployeeTask>>(`${API_ENDPOINTS.EMPLOYEE.TASKS}${params}`)
  },

  // Update task status
  updateTask: async (taskPublicId: string, request: UpdateTaskRequest): Promise<EmployeeTask> => {
    return apiClient.put<EmployeeTask>(API_ENDPOINTS.EMPLOYEE.TASK_UPDATE(taskPublicId), request)
  },

  // Get employee shifts
  getShifts: async (): Promise<PaginatedResponse<EmployeeShift>> => {
    return apiClient.get<PaginatedResponse<EmployeeShift>>(API_ENDPOINTS.EMPLOYEE.SHIFTS)
  },

  // Get employee trainings
  getTrainings: async (status?: "ASSIGNED" | "IN_PROGRESS" | "COMPLETED"): Promise<PaginatedResponse<EmployeeTrainingAssignment>> => {
    const params = status ? `?status=${status}` : ""
    return apiClient.get<PaginatedResponse<EmployeeTrainingAssignment>>(`${API_ENDPOINTS.EMPLOYEE.TRAININGS}${params}`)
  },

  // Update training status
  updateTrainingStatus: async (trainingPublicId: string, request: UpdateTrainingStatusRequest): Promise<EmployeeTrainingAssignment> => {
    return apiClient.put<EmployeeTrainingAssignment>(API_ENDPOINTS.EMPLOYEE.TRAINING_UPDATE(trainingPublicId), request)
  },

  // Get leave requests
  getLeaveRequests: async (status?: "PENDING" | "APPROVED" | "REJECTED"): Promise<PaginatedResponse<EmployeeLeaveRequest>> => {
    const params = status ? `?status=${status}` : ""
    return apiClient.get<PaginatedResponse<EmployeeLeaveRequest>>(`${API_ENDPOINTS.EMPLOYEE.LEAVE_REQUESTS}${params}`)
  },

  // Create leave request
  createLeaveRequest: async (request: CreateLeaveRequestRequest): Promise<EmployeeLeaveRequest> => {
    return apiClient.post<EmployeeLeaveRequest>(API_ENDPOINTS.EMPLOYEE.LEAVE_REQUEST_CREATE, request)
  },

  // Get announcements
  getAnnouncements: async (): Promise<PaginatedResponse<Announcement>> => {
    return apiClient.get<PaginatedResponse<Announcement>>(API_ENDPOINTS.ANNOUNCEMENTS.LIST)
  }
}

// Employee Dashboard Data Aggregation
export const employeeDashboardApi = {
  // Get employee stats (aggregated data)
  getStats: async (): Promise<EmployeeStats> => {
    try {
      // Fetch all data in parallel
      const [tasksResponse, shiftsResponse, trainingsResponse, leaveRequestsResponse] = await Promise.all([
        employeeApi.getTasks(),
        employeeApi.getShifts(),
        employeeApi.getTrainings(),
        employeeApi.getLeaveRequests()
      ])

      // Calculate stats
      const tasks = tasksResponse.content
      const shifts = shiftsResponse.content
      const trainings = trainingsResponse.content
      const leaveRequests = leaveRequestsResponse.content

      // Calculate shifts this week
      const now = new Date()
      const startOfWeek = new Date(now)
      startOfWeek.setDate(now.getDate() - now.getDay())
      const endOfWeek = new Date(startOfWeek)
      endOfWeek.setDate(startOfWeek.getDate() + 6)

      const shiftsThisWeek = shifts.filter(shift => {
        const shiftDate = new Date(shift.startAt)
        return shiftDate >= startOfWeek && shiftDate <= endOfWeek
      }).length

      // Calculate pending tasks
      const pendingTasks = tasks.filter(task => task.status === "TODO").length

      // Calculate training status
      const activeTraining = trainings.find(t => t.status === "ASSIGNED" || t.status === "IN_PROGRESS")
      const trainingStatus = activeTraining ? activeTraining.status : "NONE"

      // Calculate completed tasks
      const completedTasks = tasks.filter(task => task.status === "DONE").length

      // Calculate pending leave requests
      const pendingLeaveRequests = leaveRequests.filter(request => request.status === "PENDING").length

      return {
        shiftsThisWeek,
        pendingTasks,
        trainingStatus: trainingStatus as "NONE" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED",
        leaveBalance: 20, // Default leave balance - could be calculated from backend
        totalShifts: shifts.length,
        completedTasks,
        pendingLeaveRequests
      }
    } catch (error) {
      console.error("Error fetching employee stats:", error)
      // Return default stats on error
      return {
        shiftsThisWeek: 0,
        pendingTasks: 0,
        trainingStatus: "NONE",
        leaveBalance: 20,
        totalShifts: 0,
        completedTasks: 0,
        pendingLeaveRequests: 0
      }
    }
  },

  // Get today's tasks
  getTodayTasks: async (): Promise<TodayTask[]> => {
    try {
      const response = await employeeApi.getTasks()
      const today = new Date().toISOString().split('T')[0]
      
      return response.content
        .filter(task => task.createdAt.startsWith(today))
        .map(task => ({
          publicId: task.publicId,
          id: task.publicId,
          title: task.title,
          description: task.description,
          priority: "MEDIUM",
          status: task.status,
          dueDate: task.createdAt,
          canReply: true
        }))
    } catch (error) {
      console.error("Error fetching today's tasks:", error)
      return []
    }
  },

  // Get announcements
  getAnnouncements: async (): Promise<PaginatedResponse<Announcement>> => {
    return employeeApi.getAnnouncements()
  },

  // Get calendar events (shifts, tasks, trainings)
  getCalendarEvents: async (startDate: string, endDate: string): Promise<CalendarEvent[]> => {
    try {
      const [tasksResponse, shiftsResponse, trainingsResponse] = await Promise.all([
        employeeApi.getTasks(),
        employeeApi.getShifts(),
        employeeApi.getTrainings()
      ])

      const events: CalendarEvent[] = []

      // Add tasks
      if (tasksResponse.content) {
        tasksResponse.content.forEach(task => {
          // Use createdAt as the task date since there's no dueDate in the backend
          const taskDate = new Date(task.createdAt).toISOString().split('T')[0]
          
          events.push({
            id: `task-${task.publicId}`,
            title: task.title,
            type: "task",
            startTime: task.createdAt,
            endTime: task.createdAt,
            description: task.description,
            status: task.status === "DONE" ? "completed" : "pending",
            canReply: true,
            date: taskDate
          })
        })
      }

      // Add shifts
      if (shiftsResponse.content) {
        shiftsResponse.content.forEach(shift => {
          const startTime = new Date(shift.startAt).toLocaleTimeString('en-US', { 
            hour: '2-digit', 
            minute: '2-digit',
            hour12: false 
          })
          const endTime = new Date(shift.endAt).toLocaleTimeString('en-US', { 
            hour: '2-digit', 
            minute: '2-digit',
            hour12: false 
          })
          
          // Ensure we have a proper date string
          const shiftDate = new Date(shift.startAt).toISOString().split('T')[0]
          
          events.push({
            id: `shift-${shift.publicId}`,
            title: "Work Shift",
            type: "shift",
            startTime,
            endTime,
            location: "Hotel",
            status: "in-progress",
            date: shiftDate
          })
        })
      }

      // Add trainings
      if (trainingsResponse.content) {
        trainingsResponse.content.forEach(training => {
          // Use training start date for the calendar event
          const trainingStartDate = training.trainingStartDate ? 
            new Date(training.trainingStartDate).toISOString().split('T')[0] : 
            (training.assignedAt ? new Date(training.assignedAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0])
          
          events.push({
            id: `training-${training.trainingPublicId}`,
            title: training.trainingTitle,
            type: "training",
            startTime: "All Day",
            endTime: "All Day",
            description: `Training: ${training.trainingStartDate ? new Date(training.trainingStartDate).toLocaleDateString() : 'TBD'} - ${training.trainingEndDate ? new Date(training.trainingEndDate).toLocaleDateString() : 'TBD'}`,
            status: training.status === "COMPLETED" ? "completed" : "in-progress",
            date: trainingStartDate,
            startDate: training.trainingStartDate ? new Date(training.trainingStartDate).toISOString().split('T')[0] : undefined,
            endDate: training.trainingEndDate ? new Date(training.trainingEndDate).toISOString().split('T')[0] : undefined
          })
        })
      }

      return events
    } catch (error) {
      console.error("Error fetching calendar events:", error)
      return []
    }
  }
}

// ==================== LOYALTY API ====================

export const loyaltyApi = {
  // Get loyalty account for current user
  getAccount: async (): Promise<LoyaltyAccount> => {
    return apiClient.get<LoyaltyAccount>(API_ENDPOINTS.LOYALTY.ACCOUNT)
  },

  // Get loyalty account by user ID
  getAccountByUser: async (userId: string): Promise<LoyaltyAccount> => {
    return apiClient.get<LoyaltyAccount>(API_ENDPOINTS.ADMIN_LOYALTY.ACCOUNT_BY_USER(userId))
  },

  // Get loyalty transactions for current user
  getTransactions: async (): Promise<PaginatedResponse<LoyaltyTransaction>> => {
    return apiClient.get<PaginatedResponse<LoyaltyTransaction>>(API_ENDPOINTS.LOYALTY.TRANSACTIONS)
  },

  // Get loyalty statistics
  getStatistics: async (): Promise<any> => {
    return apiClient.get<any>(API_ENDPOINTS.LOYALTY.STATISTICS)
  },

  // Admin: Get all loyalty accounts
  getAllAccounts: async (): Promise<PaginatedResponse<LoyaltyAccount>> => {
    return apiClient.get<PaginatedResponse<LoyaltyAccount>>(API_ENDPOINTS.ADMIN_LOYALTY.ACCOUNTS)
  },

  // Admin: Get all loyalty transactions
  getAllTransactions: async (): Promise<PaginatedResponse<LoyaltyTransaction>> => {
    return apiClient.get<PaginatedResponse<LoyaltyTransaction>>(API_ENDPOINTS.ADMIN_LOYALTY.TRANSACTIONS)
  }
}

// ==================== ANALYTICS API ====================

// ==================== ADMIN API ====================

export const adminApi = {
  // Get all reservations (admin)
  getAllReservations: async (page: number = 0, size: number = 1000): Promise<PaginatedResponse<any>> => {
    return apiClient.get<PaginatedResponse<any>>(`/admin/reservations?page=${page}&size=${size}`)
  },

  // Get all rooms (admin)
  getAllRooms: async (page: number = 0, size: number = 1000): Promise<PaginatedResponse<any>> => {
    return apiClient.get<PaginatedResponse<any>>(`/rooms?page=${page}&size=${size}`)
  },

  // Get all events (admin)
  getAllEvents: async (page: number = 0, size: number = 1000): Promise<PaginatedResponse<any>> => {
    return apiClient.get<PaginatedResponse<any>>(`/admin/events?page=${page}&size=${size}`)
  },

  // Get event statistics (admin)
  getEventStatistics: async (): Promise<any> => {
    return apiClient.get<any>('/admin/events/statistics')
  }
}

export const analyticsApi = {
  // Get dashboard data
  getDashboardData: async (): Promise<any> => {
    return apiClient.get<any>('/admin/analytics/dashboard')
  },

  // Get revenue analytics
  getRevenueAnalytics: async (startDate: string, endDate: string): Promise<any> => {
    return apiClient.get<any>(`/admin/analytics/revenue?startDate=${startDate}&endDate=${endDate}`)
  },

  // Get revenue trends
  getRevenueTrends: async (months: number = 12): Promise<any> => {
    return apiClient.get<any>(`/admin/analytics/revenue/trends?months=${months}`)
  },

  // Get occupancy metrics
  getOccupancyMetrics: async (startDate: string, endDate: string): Promise<any> => {
    return apiClient.get<any>(`/admin/analytics/occupancy?startDate=${startDate}&endDate=${endDate}`)
  },

  // Get customer insights
  getCustomerInsights: async (): Promise<any> => {
    return apiClient.get<any>('/admin/analytics/customers')
  },

  // Get employee performance
  getEmployeePerformance: async (): Promise<any> => {
    return apiClient.get<any>('/admin/analytics/employees/performance')
  },

  // Get employee productivity
  getEmployeeProductivity: async (): Promise<any> => {
    return apiClient.get<any>('/admin/analytics/employees/productivity')
  },

  // Get operational KPIs
  getOperationalKPIs: async (): Promise<any> => {
    return apiClient.get<any>('/admin/analytics/kpis')
  },

  // Get system performance
  getSystemPerformance: async (): Promise<any> => {
    return apiClient.get<any>('/admin/analytics/system-performance')
  }
}

// ==================== FEEDBACK API ====================

export const feedbackApi = {
  // Get user's feedback
  getUserFeedbacks: async (): Promise<PaginatedResponse<Feedback>> => {
    return apiClient.get<PaginatedResponse<Feedback>>(API_ENDPOINTS.FEEDBACK.MY)
  },

  // Create feedback
  createFeedback: async (request: CreateFeedbackRequest): Promise<Feedback> => {
    return apiClient.post<Feedback>(API_ENDPOINTS.FEEDBACK.CREATE, request)
  },

  // Admin: Get all feedbacks
  getAllFeedbacks: async (): Promise<PaginatedResponse<Feedback>> => {
    return apiClient.get<PaginatedResponse<Feedback>>(API_ENDPOINTS.ADMIN_FEEDBACK.ALL)
  },

  // Admin: Reply to feedback
  replyToFeedback: async (feedbackPublicId: string, reply: string): Promise<Feedback> => {
    return apiClient.post<Feedback>(`/feedback-replies/feedback/${feedbackPublicId}`, { message: reply })
  }
}

// ==================== EVENT API ====================

export const eventApi = {
  // Get all available events (for browsing)
  getAllEvents: async (page: number = 0, size: number = 20): Promise<PaginatedResponse<Event>> => {
    return apiClient.get<PaginatedResponse<Event>>(`${API_ENDPOINTS.EVENTS.LIST}?page=${page}&size=${size}`)
  },

  // Get event by ID
  getEventById: async (eventPublicId: string): Promise<Event> => {
    return apiClient.get<Event>(API_ENDPOINTS.EVENTS.GET(eventPublicId))
  },

  // Search events with criteria
  searchEvents: async (criteria: EventSearchCriteria): Promise<PaginatedResponse<Event>> => {
    const params = new URLSearchParams()
    if (criteria.name) params.append('name', criteria.name)
    if (criteria.eventType) params.append('eventType', criteria.eventType)
    const instId = criteria.installationPublicId ?? criteria.installationId
    if (instId) params.append('installationPublicId', instId)
    if (criteria.minPrice) params.append('minPrice', criteria.minPrice.toString())
    if (criteria.maxPrice) params.append('maxPrice', criteria.maxPrice.toString())
    if (criteria.minCapacity) params.append('minCapacity', criteria.minCapacity.toString())
    if (criteria.page) params.append('page', criteria.page.toString())
    if (criteria.size) params.append('size', criteria.size.toString())
    
    return apiClient.get<PaginatedResponse<Event>>(`${API_ENDPOINTS.EVENTS.SEARCH}?${params.toString()}`)
  },

  // Get upcoming events
  getUpcomingEvents: async (page: number = 0, size: number = 20): Promise<PaginatedResponse<Event>> => {
    return apiClient.get<PaginatedResponse<Event>>(`${API_ENDPOINTS.EVENTS.LIST}/upcoming?page=${page}&size=${size}`)
  },

  // Get events by type
  getEventsByType: async (eventType: string, page: number = 0, size: number = 20): Promise<PaginatedResponse<Event>> => {
    return apiClient.get<PaginatedResponse<Event>>(`${API_ENDPOINTS.EVENTS.LIST}/by-type/${eventType}?page=${page}&size=${size}`)
  },

  // Get events by installation
  getEventsByInstallation: async (installationPublicId: string, page: number = 0, size: number = 20): Promise<PaginatedResponse<Event>> => {
    return apiClient.get<PaginatedResponse<Event>>(`${API_ENDPOINTS.EVENTS.LIST}/by-installation/${installationPublicId}?page=${page}&size=${size}`)
  },

  // Get user's event bookings (Page<EventBookingResponseDto>)
  getUserEventBookings: async (page: number = 0, size: number = 20): Promise<PaginatedResponse<EventBooking>> => {
    return apiClient.get<PaginatedResponse<EventBooking>>(`${API_ENDPOINTS.EVENT_BOOKINGS.MY}?page=${page}&size=${size}`)
  }
}

// ==================== ADMIN EMPLOYEES API ====================

export const adminEmployeesApi = {
  // Get all employees
  getAllEmployees: async (): Promise<Employee[]> => {
    return apiClient.get<Employee[]>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.ALL}/active`)
  },

  // Get employee by ID
  getEmployeeById: async (employeePublicId: string): Promise<Employee> => {
    return apiClient.get<Employee>(API_ENDPOINTS.ADMIN_EMPLOYEES.GET(employeePublicId))
  }
}

// ==================== ADMIN TASK MANAGEMENT API ====================

export const adminTaskApi = {
  // Get all tasks with filtering
  getAllTasks: async (status?: "TODO" | "IN_PROGRESS" | "DONE"): Promise<PaginatedResponse<AdminTask>> => {
    const params = status ? `?status=${status}` : ""
    return apiClient.get<PaginatedResponse<AdminTask>>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.TASKS}${params}`)
  },

  // Get tasks for specific employee
  getEmployeeTasks: async (employeePublicId: string, status?: "TODO" | "IN_PROGRESS" | "DONE"): Promise<PaginatedResponse<AdminTask>> => {
    const params = status ? `?status=${status}` : ""
    return apiClient.get<PaginatedResponse<AdminTask>>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.EMPLOYEE_TASKS(employeePublicId)}${params}`)
  },

  // Create new task
  createTask: async (request: CreateTaskRequest): Promise<AdminTask> => {
    return apiClient.post<AdminTask>(API_ENDPOINTS.ADMIN_EMPLOYEES.TASKS, request)
  },

  // Update task
  updateTask: async (taskPublicId: string, request: UpdateTaskRequest): Promise<AdminTask> => {
    return apiClient.put<AdminTask>(API_ENDPOINTS.ADMIN_EMPLOYEES.TASK_BY_ID(taskPublicId), request)
  },

  // Get task by ID
  getTaskById: async (taskPublicId: string): Promise<AdminTask> => {
    return apiClient.get<AdminTask>(API_ENDPOINTS.ADMIN_EMPLOYEES.TASK_BY_ID(taskPublicId))
  }
}

// ==================== ADMIN SHIFT MANAGEMENT API ====================

export const adminShiftApi = {
  // Get all shifts
  getAllShifts: async (): Promise<PaginatedResponse<AdminShift>> => {
    return apiClient.get<PaginatedResponse<AdminShift>>(API_ENDPOINTS.ADMIN_EMPLOYEES.SHIFTS)
  },

  // Get shifts for specific employee
  getEmployeeShifts: async (employeePublicId: string): Promise<PaginatedResponse<AdminShift>> => {
    return apiClient.get<PaginatedResponse<AdminShift>>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.ALL}/${employeePublicId}/shifts`)
  },

  // Create new shift
  createShift: async (request: CreateShiftRequest): Promise<AdminShift> => {
    return apiClient.post<AdminShift>(API_ENDPOINTS.ADMIN_EMPLOYEES.SHIFTS, request)
  },

  // Update shift
  updateShift: async (shiftPublicId: string, request: UpdateShiftRequest): Promise<AdminShift> => {
    return apiClient.put<AdminShift>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.SHIFTS}/${shiftPublicId}`, request)
  },

  // Delete shift
  deleteShift: async (shiftPublicId: string): Promise<void> => {
    return apiClient.delete(`${API_ENDPOINTS.ADMIN_EMPLOYEES.SHIFTS}/${shiftPublicId}`)
  },

  // Get shift by ID
  getShiftById: async (shiftPublicId: string): Promise<AdminShift> => {
    return apiClient.get<AdminShift>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.SHIFTS}/${shiftPublicId}`)
  }
}

// Training Creation Request
export interface TrainingCreateRequest {
  title: string
  startDate: string
  endDate: string
}

// Admin Training Management API
export const adminTrainingApi = {
  // Get all trainings
  getAllTrainings: async (): Promise<PaginatedResponse<Training>> => {
    return apiClient.get<PaginatedResponse<Training>>(API_ENDPOINTS.ADMIN_EMPLOYEES.TRAININGS)
  },
  
  // Create new training
  createTraining: async (request: TrainingCreateRequest): Promise<Training> => {
    return apiClient.post<Training>(API_ENDPOINTS.ADMIN_EMPLOYEES.TRAININGS, request)
  },
  
  // Get training by ID
  getTrainingById: async (trainingPublicId: string): Promise<Training> => {
    return apiClient.get<Training>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.TRAININGS}/${trainingPublicId}`)
  },
  
  // Assign training to employee
  assignTraining: async (request: EmployeeTrainingCreateRequest): Promise<EmployeeTraining> => {
    return apiClient.post<EmployeeTraining>(API_ENDPOINTS.ADMIN_EMPLOYEES.TRAINING_ASSIGN, request)
  },
  
  // Update training status
  updateTrainingStatus: async (employeePublicId: string, trainingPublicId: string, request: UpdateTrainingStatusRequest): Promise<EmployeeTraining> => {
    return apiClient.put<EmployeeTraining>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.TRAININGS}/${employeePublicId}/${trainingPublicId}/status`, request)
  },
  
  // Get employee trainings
  getEmployeeTrainings: async (employeePublicId: string): Promise<PaginatedResponse<EmployeeTraining>> => {
    return apiClient.get<PaginatedResponse<EmployeeTraining>>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.ALL}/${employeePublicId}/trainings`)
  },
  
  // Get employee trainings by training ID (for statistics)
  getEmployeeTrainingsByTrainingId: async (_trainingPublicId: string): Promise<PaginatedResponse<EmployeeTraining>> => {
    return { content: [], totalElements: 0, totalPages: 0, size: 0, number: 0 } as unknown as PaginatedResponse<EmployeeTraining>
  }
}

// Admin Leave Management API
export const adminLeaveApi = {
  // Get all pending leave requests
  getPendingLeaveRequests: async (): Promise<PaginatedResponse<LeaveRequest>> => {
    return apiClient.get<PaginatedResponse<LeaveRequest>>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.ALL}/leave-requests/pending`)
  },
  
  // Get all leave requests (with pagination and filtering)
  getAllLeaveRequests: async (): Promise<PaginatedResponse<LeaveRequest>> => {
    return apiClient.get<PaginatedResponse<LeaveRequest>>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.ALL}/leave-requests`)
  },
  
  // Approve a leave request
  approveLeaveRequest: async (requestPublicId: string): Promise<LeaveRequest> => {
    return apiClient.put<LeaveRequest>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.ALL}/leave-requests/${requestPublicId}/approve`)
  },
  
  // Reject a leave request
  rejectLeaveRequest: async (requestPublicId: string): Promise<LeaveRequest> => {
    return apiClient.put<LeaveRequest>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.ALL}/leave-requests/${requestPublicId}/reject`)
  },
  
  // Get leave requests for a specific employee
  getEmployeeLeaveRequests: async (employeePublicId: string): Promise<PaginatedResponse<LeaveRequest>> => {
    return apiClient.get<PaginatedResponse<LeaveRequest>>(`${API_ENDPOINTS.ADMIN_EMPLOYEES.ALL}/${employeePublicId}/leave-requests`)
  }
}

// Admin Event Management API
export const adminEventApi = {
  // Get all events
  getAllEvents: async (): Promise<PaginatedResponse<Event>> => {
    return apiClient.get<PaginatedResponse<Event>>(API_ENDPOINTS.ADMIN_EVENTS.ALL)
  },
  
  // Get event by ID
  getEventById: async (eventPublicId: string): Promise<Event> => {
    return apiClient.get<Event>(API_ENDPOINTS.ADMIN_EVENTS.GET(eventPublicId))
  },
  
  // Create new event
  createEvent: async (eventData: CreateEventRequest): Promise<Event> => {
    return apiClient.post<Event>(API_ENDPOINTS.ADMIN_EVENTS.CREATE, eventData)
  },
  
  // Update event
  updateEvent: async (eventPublicId: string, eventData: UpdateEventRequest): Promise<Event> => {
    return apiClient.put<Event>(API_ENDPOINTS.ADMIN_EVENTS.UPDATE(eventPublicId), eventData)
  },
  
  // Delete event
  deleteEvent: async (eventPublicId: string): Promise<void> => {
    return apiClient.delete<void>(API_ENDPOINTS.ADMIN_EVENTS.DELETE(eventPublicId))
  },
  
  // Get event statistics
  getEventStatistics: async (): Promise<any> => {
    return apiClient.get<any>(API_ENDPOINTS.ADMIN_EVENTS.STATISTICS)
  }
}

// Installation API
export const installationApi = {
  // Get all installations
  getAllInstallations: async (): Promise<Installation[]> => {
    return apiClient.get<Installation[]>(API_ENDPOINTS.INSTALLATIONS.ALL)
  },
  
  // Get installation by ID
  getInstallationById: async (installationPublicId: string): Promise<Installation> => {
    return apiClient.get<Installation>(API_ENDPOINTS.INSTALLATIONS.GET(installationPublicId))
  }
}

// ==================== EVENT BOOKING API ====================

// Event Booking Interfaces (UUIDv7)
export interface EventBookingCreateRequest {
  eventPublicId?: string
  eventId?: string
  reservationPublicId?: string | null
  reservationId?: string | null
  numberOfParticipants?: number
  specialRequests?: string
}

export interface EventBookingResponse {
  publicId: string
  id?: string
  eventPublicId: string
  eventId?: string
  eventName: string
  eventType: string
  eventStartAt: string
  eventEndAt: string
  eventPrice: number
  eventCurrency: string
  userPublicId: string
  userId?: string
  userFirstName: string
  userLastName: string
  userEmail: string
  reservationPublicId?: string
  reservationId?: string
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED'
  createdAt: string
  updatedAt: string
}

export interface EventBookingSearchCriteria {
  status?: string
  eventType?: string
  fromDate?: string
  toDate?: string
  page?: number
  size?: number
}

// Event Booking API
export const eventBookingApi = {
  // Create event booking
  createBooking: async (request: EventBookingCreateRequest): Promise<EventBookingResponse> => {
    return apiClient.post<EventBookingResponse>(API_ENDPOINTS.EVENT_BOOKINGS.CREATE, request)
  },

  // Get my event bookings
  getMyBookings: async (page: number = 0, size: number = 10): Promise<PaginatedResponse<EventBookingResponse>> => {
    return apiClient.get<PaginatedResponse<EventBookingResponse>>(`${API_ENDPOINTS.EVENT_BOOKINGS.MY}?page=${page}&size=${size}`)
  },

  // Get event booking by ID
  getBookingById: async (bookingPublicId: string): Promise<EventBookingResponse> => {
    return apiClient.get<EventBookingResponse>(API_ENDPOINTS.EVENT_BOOKINGS.GET(bookingPublicId))
  },

  // Cancel event booking
  cancelBooking: async (bookingPublicId: string, reason?: string): Promise<EventBookingResponse> => {
    const url = reason 
      ? `${API_ENDPOINTS.EVENT_BOOKINGS.CANCEL(bookingPublicId)}?reason=${encodeURIComponent(reason)}`
      : API_ENDPOINTS.EVENT_BOOKINGS.CANCEL(bookingPublicId)
    return apiClient.put<EventBookingResponse>(url, {})
  },

  // Search event bookings
  searchBookings: async (criteria: EventBookingSearchCriteria): Promise<PaginatedResponse<EventBookingResponse>> => {
    const params = new URLSearchParams()
    if (criteria.status) params.append('status', criteria.status)
    if (criteria.eventType) params.append('eventType', criteria.eventType)
    if (criteria.fromDate) params.append('fromDate', criteria.fromDate)
    if (criteria.toDate) params.append('toDate', criteria.toDate)
    if (criteria.page) params.append('page', criteria.page.toString())
    if (criteria.size) params.append('size', criteria.size.toString())
    
    const queryString = params.toString()
    const url = queryString 
      ? `${API_ENDPOINTS.EVENT_BOOKINGS.MY}?${queryString}`
      : API_ENDPOINTS.EVENT_BOOKINGS.MY
    
    return apiClient.get<PaginatedResponse<EventBookingResponse>>(url)
  }
}

// ==================== RESERVATION API ====================

export interface ReservationResponse {
  publicId: string
  id?: string
  roomPublicId: string
  roomId?: string
  roomNumber: string
  roomType: string
  checkIn: string
  checkOut: string
  numberOfGuests: number
  totalPrice: number
  currency: string
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED'
  pointsUsed?: number
  pointsDiscount?: number
  clientPublicId: string
  clientId?: string
  createdAt: string
  updatedAt: string
}

// Reservation API
export const reservationApi = {
  // Create reservation
  createReservation: async (request: CreateReservationRequest): Promise<ReservationResponse> => {
    return apiClient.post<ReservationResponse>(API_ENDPOINTS.CLIENT_RESERVATIONS.CREATE, request)
  },

  // Get my reservations
  getMyReservations: async (page: number = 0, size: number = 10): Promise<PaginatedResponse<ReservationResponse>> => {
    return apiClient.get<PaginatedResponse<ReservationResponse>>(`${API_ENDPOINTS.CLIENT_RESERVATIONS.MY}?page=${page}&size=${size}`)
  },

  // Get reservation by ID
  getReservationById: async (reservationPublicId: string): Promise<ReservationResponse> => {
    return apiClient.get<ReservationResponse>(API_ENDPOINTS.CLIENT_RESERVATIONS.GET(reservationPublicId))
  },

  // Cancel reservation (ClientReservationController @DeleteMapping("/{reservationPublicId}") -> 204)
  cancelReservation: async (reservationPublicId: string, reason?: string): Promise<void> => {
    const url = reason
      ? `${API_ENDPOINTS.CLIENT_RESERVATIONS.CANCEL(reservationPublicId)}?reason=${encodeURIComponent(reason)}`
      : API_ENDPOINTS.CLIENT_RESERVATIONS.CANCEL(reservationPublicId)
    await apiClient.delete<void>(url)
  },

  // Search reservations (ClientReservationController expects checkInFrom / checkInTo)
  searchReservations: async (criteria: any): Promise<PaginatedResponse<ReservationResponse>> => {
    const params = new URLSearchParams()
    if (criteria.status) params.append('status', criteria.status)
    const checkInFrom = criteria.checkInFrom ?? criteria.fromDate
    const checkInTo = criteria.checkInTo ?? criteria.toDate
    if (checkInFrom) params.append('checkInFrom', checkInFrom)
    if (checkInTo) params.append('checkInTo', checkInTo)
    if (criteria.page) params.append('page', criteria.page.toString())
    if (criteria.size) params.append('size', criteria.size.toString())
    
    const queryString = params.toString()
    const url = queryString 
      ? `${API_ENDPOINTS.CLIENT_RESERVATIONS.SEARCH}?${queryString}`
      : API_ENDPOINTS.CLIENT_RESERVATIONS.MY
    
    return apiClient.get<PaginatedResponse<ReservationResponse>>(url)
  }
}

export const announcementApi = {
  getVisibleAnnouncements: async (page: number = 0, size: number = 50): Promise<PaginatedResponse<Announcement>> => {
    return apiClient.get<PaginatedResponse<Announcement>>(`${API_ENDPOINTS.ANNOUNCEMENTS.LIST}?page=${page}&size=${size}`)
  },
  createAnnouncement: async (payload: {
    title: string
    content: string
    priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"
    targetDepartment?: string
    targetRole?: string
  }): Promise<Announcement> => {
    return apiClient.post<Announcement>(API_ENDPOINTS.ADMIN_ANNOUNCEMENTS.CREATE, payload)
  },
  archiveAnnouncement: async (announcementPublicId: string): Promise<Announcement> => {
    return apiClient.patch<Announcement>(API_ENDPOINTS.ADMIN_ANNOUNCEMENTS.ARCHIVE(announcementPublicId))
  },
  getReplies: async (announcementPublicId: string): Promise<AnnouncementReply[]> => {
    return apiClient.get<AnnouncementReply[]>(API_ENDPOINTS.ANNOUNCEMENTS.REPLIES(announcementPublicId))
  },
  addReply: async (announcementPublicId: string, message: string): Promise<AnnouncementReply> => {
    return apiClient.post<AnnouncementReply>(API_ENDPOINTS.ANNOUNCEMENTS.REPLIES(announcementPublicId), { message })
  },
}

export interface PropertySummary {
  publicId: string
  code: string
  name: string
  brand?: string | null
  timezone: string
  currency: string
  address?: string | null
  countryCode?: string | null
  active: boolean
  createdAt?: string
  updatedAt?: string
}

export const propertyApi = {
  getProperties: async (): Promise<PropertySummary[]> => {
    return apiClient.get<PropertySummary[]>("/properties")
  },
}

// ==================== 7-STATE OPERATIONAL ROOM API (P4-W4-T02) ====================

export const roomOperationalApi = {
  transitionStatus: async (
    roomPublicId: string,
    body: {
      newOperationalStatus: OperationalRoomStatus
      reason?: string
      notes?: string
    },
  ): Promise<Room> => {
    return apiClient.put<Room>(
      `/rooms/employee/${roomPublicId}/operational-status`,
      body,
    )
  },
  getStatusHistory: async (
    roomPublicId: string,
    page = 0,
    size = 25,
  ): Promise<PaginatedResponse<RoomStatusHistoryItem>> => {
    return apiClient.get<PaginatedResponse<RoomStatusHistoryItem>>(
      `/rooms/employee/${roomPublicId}/status-history?page=${page}&size=${size}`,
    )
  },
  runStayoverRollover: async (
    propertyPublicId?: string | null,
    reason?: string,
  ): Promise<NightAuditRolloverResponse> => {
    const qs = new URLSearchParams()
    if (propertyPublicId) qs.set("propertyPublicId", propertyPublicId)
    if (reason && reason.trim()) qs.set("reason", reason.trim())
    const suffix = qs.toString() ? `?${qs.toString()}` : ""
    return apiClient.post<NightAuditRolloverResponse>(
      `/rooms/employee/night-audit/stayover-rollover${suffix}`,
    )
  },
}

// ==================== ABS ATTRIBUTES, CONNECTIONS & VIRTUAL SUITES API (P4-W4-T03) ====================

export const roomMerchandisingApi = {
  listAttributes: async (includeInactive = false): Promise<RoomAttribute[]> => {
    const suffix = includeInactive ? "?includeInactive=true" : ""
    return apiClient.get<RoomAttribute[]>(`/room-attributes${suffix}`)
  },
  createAttribute: async (body: RoomAttributeRequest): Promise<RoomAttribute> => {
    return apiClient.post<RoomAttribute>("/room-attributes", body)
  },
  updateAttribute: async (
    publicId: string,
    body: RoomAttributeRequest,
  ): Promise<RoomAttribute> => {
    return apiClient.put<RoomAttribute>(`/room-attributes/${publicId}`, body)
  },
  deleteAttribute: async (publicId: string): Promise<void> => {
    await apiClient.delete<void>(`/room-attributes/${publicId}`)
  },
  getRoomAttributes: async (roomPublicId: string): Promise<RoomAttributeSummary[]> => {
    return apiClient.get<RoomAttributeSummary[]>(`/rooms/${roomPublicId}/attributes`)
  },
  replaceRoomAttributes: async (
    roomPublicId: string,
    attributeCodes: string[],
  ): Promise<RoomAttributeSummary[]> => {
    return apiClient.put<RoomAttributeSummary[]>(`/rooms/${roomPublicId}/attributes`, {
      attributeCodes,
    })
  },
  getRoomConnections: async (roomPublicId: string): Promise<RoomConnection[]> => {
    return apiClient.get<RoomConnection[]>(`/rooms/${roomPublicId}/connections`)
  },
  createRoomConnection: async (
    roomPublicId: string,
    targetRoomPublicId: string,
    connectionType: RoomConnectionType = "INTERIOR_DOOR",
  ): Promise<RoomConnection> => {
    return apiClient.post<RoomConnection>(`/rooms/${roomPublicId}/connections`, {
      targetRoomPublicId,
      connectionType,
    })
  },
  deleteRoomConnection: async (
    roomPublicId: string,
    targetRoomPublicId: string,
  ): Promise<void> => {
    await apiClient.delete<void>(`/rooms/${roomPublicId}/connections/${targetRoomPublicId}`)
  },
  getRoomVirtualSuites: async (roomPublicId: string): Promise<VirtualSuiteSummary[]> => {
    return apiClient.get<VirtualSuiteSummary[]>(`/rooms/${roomPublicId}/virtual-suites`)
  },
  listVirtualSuites: async (params?: {
    propertyPublicId?: string | null
    checkIn?: string
    checkOut?: string
    minCapacity?: number
    includeInactive?: boolean
  }): Promise<VirtualSuite[]> => {
    const qs = new URLSearchParams()
    if (params?.propertyPublicId) qs.set("propertyPublicId", params.propertyPublicId)
    if (params?.checkIn && params?.checkOut) {
      qs.set("checkIn", params.checkIn)
      qs.set("checkOut", params.checkOut)
    }
    if (params?.minCapacity && params.minCapacity > 0) {
      qs.set("minCapacity", String(params.minCapacity))
    }
    if (params?.includeInactive) qs.set("includeInactive", "true")
    const suffix = qs.toString() ? `?${qs.toString()}` : ""
    return apiClient.get<VirtualSuite[]>(`/virtual-suites${suffix}`)
  },
  getVirtualSuite: async (
    publicId: string,
    params?: { checkIn?: string; checkOut?: string },
  ): Promise<VirtualSuite> => {
    const qs = new URLSearchParams()
    if (params?.checkIn && params?.checkOut) {
      qs.set("checkIn", params.checkIn)
      qs.set("checkOut", params.checkOut)
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : ""
    return apiClient.get<VirtualSuite>(`/virtual-suites/${publicId}${suffix}`)
  },
  createVirtualSuite: async (body: VirtualSuiteRequest): Promise<VirtualSuite> => {
    return apiClient.post<VirtualSuite>("/virtual-suites", body)
  },
  updateVirtualSuite: async (
    publicId: string,
    body: VirtualSuiteRequest,
  ): Promise<VirtualSuite> => {
    return apiClient.put<VirtualSuite>(`/virtual-suites/${publicId}`, body)
  },
  deleteVirtualSuite: async (publicId: string): Promise<void> => {
    await apiClient.delete<void>(`/virtual-suites/${publicId}`)
  },
}

// ==================== RICH ROOM MEDIA GALLERY API (P4-W4-T04 / V20) ====================

export const roomMediaApi = {
  listPhotos: async (
    roomPublicId: string,
    includeInactive = false,
  ): Promise<RoomPhoto[]> => {
    const suffix = includeInactive ? "?includeInactive=true" : ""
    return apiClient.get<RoomPhoto[]>(`${API_ENDPOINTS.ROOM_PHOTOS.LIST(roomPublicId)}${suffix}`)
  },
  addPhoto: async (
    roomPublicId: string,
    body: RoomPhotoCreateRequest,
  ): Promise<RoomPhoto> => {
    return apiClient.post<RoomPhoto>(API_ENDPOINTS.ROOM_PHOTOS.ADD(roomPublicId), body)
  },
  updatePhoto: async (
    roomPublicId: string,
    photoPublicId: string,
    body: RoomPhotoUpdateRequest,
  ): Promise<RoomPhoto> => {
    return apiClient.put<RoomPhoto>(
      API_ENDPOINTS.ROOM_PHOTOS.UPDATE(roomPublicId, photoPublicId),
      body,
    )
  },
  reorderPhotos: async (
    roomPublicId: string,
    orderedPhotoPublicIds: string[],
  ): Promise<RoomPhoto[]> => {
    return apiClient.patch<RoomPhoto[]>(API_ENDPOINTS.ROOM_PHOTOS.REORDER(roomPublicId), {
      orderedPhotoPublicIds,
    } satisfies RoomPhotoReorderRequest)
  },
  deletePhoto: async (
    roomPublicId: string,
    photoPublicId: string,
  ): Promise<void> => {
    await apiClient.delete<void>(API_ENDPOINTS.ROOM_PHOTOS.DELETE(roomPublicId, photoPublicId))
  },
}

// ==================== BFF DASHBOARD COMPOSITION API (P4-W3-T04) ====================

export const dashboardBffApi = {
  getAdminDashboard: async (
    scope: AdminDashboardScope = "command",
  ): Promise<AdminDashboardPayload> => {
    return apiClient.get<AdminDashboardPayload>(`/dashboard/admin?scope=${scope}`)
  },
  getStaffDashboard: async (): Promise<StaffDashboardPayload> => {
    return apiClient.get<StaffDashboardPayload>("/dashboard/staff")
  },
}
