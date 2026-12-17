# Phase 4 — Wave 3 Frontend Correctness, Security & API Integration Audit

- **Document ID:** `AUDIT-FE-W3-001`
- **Card Reference:** `P4-W3-T01` (Phase 4 — Wave 3)
- **Baseline Audited:** `personal/main` @ `7227f03` (React `19.3.1`, Next.js `16.5.1`, Spring Boot `4.1.3` / Java `25`)
- **Scope:** All routes in `frontend/app/**`, components in `frontend/components/**`, hooks in `frontend/hooks/**`, and API/BFF contracts in `frontend/lib/api.ts` + `frontend/lib/bff/proxy-allowlist.ts` vs. all 19 Spring Boot `@RestController`s.

---

## 1. Executive Summary

A 3-pass read-only static audit (Mock & Dead-UI, Frontend↔Backend API Contract, and ESLint/React 19 Security Hygiene) identified **4 high-severity security/guard issues**, **15+ broken API contract / DTO mismatches**, **11 files containing hardcoded mock datasets or silent fake fallbacks**, **17+ dead buttons / 4 broken nav links**, **47 debug `console.log`/`console.warn` statements**, and **React 19 / SSR hydration anti-patterns**.

All P0/P1 security, contract, zero-mock wiring, and hydration fixes are remediated in **`P4-W3-T01`**. Full layout/workspace redesigns (`AUDITOR`, `HOUSEKEEPING`, `FRONT_DESK`, `ADMIN`, and mobile Guest PWA) follow cleanly on top of this verified baseline in **`P4-W3-T02`–`P4-W3-T05`**.

---

## 2. Findings & Remediation Matrix

### 2.1 Security & Route Guard Findings

| ID | Severity | Location | Finding | Remediation |
| :--- | :--- | :--- | :--- | :--- |
| `FE-SEC-01` | **HIGH** | `components/admin/room-management.tsx:484-492`, `components/room-search.tsx:548-556` | DOM XSS risk via `parentElement.innerHTML = ...` interpolating `${room.roomType}` and `${room.number}` in image `onError` handlers. | **Fixed in T01:** Replaced with safe React image-error state (`failedImages` Set) rendering JSX fallback. |
| `FE-SEC-02` | **HIGH** | `components/admin/booking-management.tsx:104,131`, `components/room-booking-modal.tsx:74` | Direct mutating `fetch('/api/bff/...')` bypassed `apiClient`, omitting `X-CSRF-Token` and `X-Property-Id` (rejected `403` by BFF CSRF guard). | **Fixed in T01:** Routed through `apiClient` / typed API modules. |
| `FE-SEC-03` | **HIGH** | `app/admin/{employees,reservations,loyalty,feedback}/page.tsx` | 4 admin pages lacked `<ProtectedRoute requiredRole="ADMIN">` wrappers. | **Fixed in T01:** Wrapped all 4 pages in `<ProtectedRoute requiredRole="ADMIN">`. |
| `FE-SEC-04` | **MEDIUM** | `components/admin/user-management.tsx` | Role filter and Create/Edit modals restricted to legacy 3-role `'ADMIN' \| 'EMPLOYEE' \| 'CLIENT'`. | **Fixed in T01:** Upgraded to `CANONICAL_ASSIGNABLE_ROLES` and `getRoleLabel()` from `lib/rbac.ts`. |

### 2.2 Frontend ↔ Backend API Contract & DTO Findings

| ID | Severity | Frontend Location | Mismatch vs. Spring Boot Controller / DTO | Remediation |
| :--- | :--- | :--- | :--- | :--- |
| `FE-API-01` | **HIGH** | `lib/api.ts:209, 1830-1835` (`reservationApi.cancelReservation`) | Sent `PUT /client/reservations/{id}/cancel`; backend `ClientReservationController` expects `DELETE /api/client/reservations/{reservationPublicId}` (`204 No Content`). | **Fixed in T01.** |
| `FE-API-02` | **HIGH** | `lib/api.ts:1494` (`eventApi.getEventsByInstallation`) | Called `/events/installation/{id}`; backend `EventController` is `/events/by-installation/{id}`. | **Fixed in T01.** |
| `FE-API-03` | **HIGH** | `lib/api.ts:1498` (`eventApi.getUserEventBookings`) | Typed as `EventBooking[]`; backend returns `Page<EventBookingResponseDto>` (`{ content }`). | **Fixed in T01.** |
| `FE-API-04` | **HIGH** | `lib/api.ts:1841-1842` (`reservationApi.searchReservations`) | Sent `fromDate`/`toDate`; backend expects `checkInFrom`/`checkInTo`. | **Fixed in T01.** |
| `FE-API-05` | **HIGH** | `lib/api.ts:908-911` (`RedeemPointsRequest`) | Sent `description`; backend `RedeemPointsRequestDto` expects `reason`. | **Fixed in T01.** |
| `FE-API-06` | **HIGH** | `components/admin/booking-management.tsx:54`, `components/admin/training-management.tsx:133`, `components/room-search.tsx:204-214` | Accessed `.id` / `.userId` (`undefined`) instead of UUIDv7 `.publicId` / `.employeePublicId` and sent `roomId` instead of `roomPublicId`. | **Fixed in T01.** |
| `FE-API-07` | **MEDIUM** | `lib/api.ts` (`Announcement`, `EmployeeTrainingAssignment`, `LeaveRequest`, `EventBooking`, `PaginatedResponse`) | Field drift (`isActive` vs `status`, `trainingStartDate` vs `startDate`, nested `employee` vs flat `employeeName`/`employeeEmail`, `currentPage`/`pageSize` vs `number`/`size`). | **Fixed in T01** (canonical fields aligned with backward-compatible optional aliases). |
| `FE-API-08` | **MEDIUM** | `lib/api.ts` (`API_ENDPOINTS`) | Non-existent / un-allowlisted endpoints (`/admin/announcements`, `/admin/event-bookings`, `/admin/feedback/{id}/reply`, `/loyalty/balance`). | **Fixed in T01:** Pointed to actual controllers (`/announcements`, `/event-bookings`, `/feedback-replies/feedback/{id}`, `/admin/loyalty/statistics`). |

### 2.3 Mock Data & Silent Fallback Findings

| ID | Severity | Location | Finding | Remediation |
| :--- | :--- | :--- | :--- | :--- |
| `FE-MOCK-01` | **HIGH** | `components/admin/dashboard-overview.tsx:261-380` | Silently substituted fake `$1250`, `78.5%`, `12/15 rooms`, `150 users` when DB was empty or API failed. | **Fixed in T01:** Zero mock fallbacks; renders real `0` counts and explicit error banner on failure. |
| `FE-MOCK-02` | **HIGH** | `components/admin/analytics-dashboard.tsx:192-280` | Catch-block substituted fake `$125,000` revenue, `1,250` customers, `850` bookings. | **Fixed in T01:** Removed catch-block mock fallback; renders real API values + error banner. |
| `FE-MOCK-03` | **HIGH** | `app/employee/announcements/page.tsx:37-105` | Rendered 4 hardcoded fake announcements instead of calling `GET /api/bff/announcements`. | **Fixed in T01:** Wired directly to `announcementApi.getAllAnnouncements()` with honest empty state. |
| `FE-MOCK-04` | **HIGH** | `components/room-search.tsx:119-178, 314-359` | Catch-blocks silently rendered fake `mockRooms`. | **Fixed in T01:** Removed fake `mockRooms`; renders explicit error state and empty state. |
| `FE-MOCK-05` | **MEDIUM** | `components/employee-dashboard.tsx:58-76` | Skipped real announcements fetch and fell back to fake `leaveBalance: 20`. | **Fixed in T01:** Wired real announcements + honest `0` fallback on empty, explicit error banner. |
| `FE-MOCK-06` | **LOW** | `app/calendar/page.tsx`, `app/rooms/[id]/page.tsx`, `app/loyalty-history/page.tsx`, `components/admin/system-settings.tsx` | Legacy v0 pages containing static mock fixtures. | **Tracked for T03 / T05** (replaced by dedicated Role Workspaces & Luxury Guest PWA). |

### 2.4 Dead UI, Branding, Debug Spam & React 19 Hygiene

| ID | Severity | Location | Finding | Remediation |
| :--- | :--- | :--- | :--- | :--- |
| `FE-UX-01` | **MEDIUM** | `components/employee-navigation.tsx:76, 129, 135` | Legacy `"RoomReserve"` branding and 404 `/employee/profile` + `/employee/settings` links. | **Fixed in T01:** Renamed to `"MyBooking"` and pointed to `/profile`. |
| `FE-UX-02` | **MEDIUM** | `components/employee-dashboard.tsx:332, 344, 372` | Dead `"View All Announcements"` and `"View Profile"` buttons with no click handler. | **Fixed in T01:** Wired via Next.js `router.push(...)` / `<Link>`. |
| `FE-HYG-01` | **MEDIUM** | `app/admin/page.tsx:21`, `components/ui/sidebar.tsx:610-612` | SSR hydration mismatch (`new Date().toLocaleString()` in JSX; `Math.random()` in `useMemo`). | **Fixed in T01:** Deterministic width in `SidebarMenuSkeleton`; client-mounted timestamp. |
| `FE-HYG-02` | **MEDIUM** | `dashboard-overview.tsx` (26), `training-management.tsx` (14), `analytics-dashboard.tsx` (4), etc. | 47 leftover debug `console.log` / `console.warn` statements. | **Fixed in T01:** Stripped debug spam from audited operational & admin components. |

---

## 3. Pass 2 — Runtime & Data-Fidelity Supplementary Audit Plan

Static analysis cannot observe live Jackson serialization nuances (`BigDecimal`, `LocalDateTime`, `Page<T>`), runtime HTTP `400`/`403`/`409` validation flows, browser hydration console errors, or responsive (`375px`) overflow. Pass 2 closes these gaps across Wave 3:
1. **`P4-W3-T01` Guided Manual Smoke Test:** Live verification on the 7-container Compose stack with real seeded PostgreSQL rows confirming zero fake numbers, honest empty states, working buttons, real announcements, and 10-role user dropdowns.
2. **`P4-W3-T04` Automated CI Gates:** Zod runtime schema validation on BFF composition payloads + Playwright `data-fidelity.spec.ts` asserting exact PostgreSQL records in the browser + `page.on('console')` / `page.on('pageerror')` zero-error gate.
3. **`P4-W3-T02` / `T03` / `T05` Visual & Mobile Gates:** Responsive `WorkspaceShell` + Playwright horizontal-overflow checks (`scrollWidth <= innerWidth` at `1280px` and `375px`) + manual screenshot sign-off on every card.
