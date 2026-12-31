import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { DS_CHART_PALETTE, getSemanticChartColor } from "@/components/ds"
import { resolveOperationalStatus } from "@/lib/api"
import { RoomItemSchema } from "@/lib/bff/dashboard-schemas"
import { buildCsvContent, escapeCsvCell } from "@/lib/csv-export"
import { getDefaultWorkspacePath, type UserRole } from "@/lib/rbac"

const FRONTEND_ROOT = path.resolve(__dirname, "../..")

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND_ROOT, relativePath), "utf-8")
}

describe("P4-W3-T03 Purpose-Built Role Workspaces Contracts", () => {
  it("routes every canonical and legacy role to its dedicated landing workspace", () => {
    const expectedLanding: Record<UserRole, string> = {
      SUPER_ADMIN: "/admin",
      ADMIN: "/admin",
      PROPERTY_MANAGER: "/admin",
      REVENUE_MANAGER: "/admin",
      EVENT_COORDINATOR: "/admin",
      AUDITOR: "/admin/audit",
      HOUSEKEEPING: "/employee/housekeeping",
      MAINTENANCE: "/employee/housekeeping",
      FRONT_DESK: "/employee/front-desk",
      EMPLOYEE: "/employee/front-desk",
      CLIENT: "/rooms",
      GUEST: "/rooms",
    }

    for (const [role, expectedPath] of Object.entries(expectedLanding)) {
      expect(getDefaultWorkspacePath(role as UserRole)).toBe(expectedPath)
    }
  })

  it("enforces strict read-only boundary and zero mutations in Compliance Audit Console (/admin/audit)", () => {
    const source = readFrontendFile("app/admin/audit/page.tsx")
    expect(source).toContain("<ProtectedRoute")
    expect(source).toContain("<AdminLayout")
    expect(source).toContain("activePropertyPublicId")
    expect(source).toContain('dashboardBffApi.getAdminDashboard("audit")')
    expect(source).toContain("EnterpriseDataTable")
    expect(source).toContain("BentoKpiCard")

    // Zero mutating HTTP calls permitted in Compliance Audit Console
    expect(source).not.toMatch(/apiClient\.(post|put|patch|delete)\s*\(/i)
  })

  it("wires Housekeeping & Engineering Board (/employee/housekeeping) to BFF composition and 7-state room transitions", () => {
    const source = readFrontendFile("app/employee/housekeeping/page.tsx")
    const api = readFrontendFile("lib/api.ts")
    const composer = readFrontendFile("lib/bff/dashboard-composer.ts")
    expect(source).toContain("<ProtectedRoute")
    expect(source).toContain("<StaffWorkspaceShell")
    expect(source).toContain("activePropertyPublicId")
    expect(source).toContain("dashboardBffApi.getStaffDashboard()")
    expect(source).toContain("roomOperationalApi.transitionStatus")
    expect(api).toContain("/rooms/employee/${roomPublicId}/operational-status")
    expect(source).toContain("FloorRoomGrid")
    expect(source).toContain("EnterpriseDataTable")
    expect(composer).toContain("/api/rooms/employee/search")
  })

  it("wires Front Desk Workspace (/employee/front-desk) to BFF composition and 7-state room transition mutations", () => {
    const source = readFrontendFile("app/employee/front-desk/page.tsx")
    const composer = readFrontendFile("lib/bff/dashboard-composer.ts")
    expect(source).toContain("<ProtectedRoute")
    expect(source).toContain("<StaffWorkspaceShell")
    expect(source).toContain("activePropertyPublicId")
    expect(source).toContain("dashboardBffApi.getStaffDashboard()")
    expect(source).toContain("roomOperationalApi.transitionStatus")
    expect(source).toContain("Check In (OC)")
    expect(source).toContain("Check Out → VD")
    expect(source).toContain("<ShiftCalendar")
    expect(source).toContain("FloorRoomGrid")
    expect(source).toContain("EnterpriseDataTable")
    expect(composer).toContain("/api/employee/reservations/search")
  })

  it("migrates Executive Admin Command Deck (/admin) and Analytics Studio to single round-trip BFF composition", () => {
    const adminLayout = readFrontendFile("components/admin/admin-layout.tsx")
    const overview = readFrontendFile("components/admin/dashboard-overview.tsx")
    const analytics = readFrontendFile("components/admin/analytics-dashboard.tsx")
    const adminPage = readFrontendFile("app/admin/page.tsx")

    expect(adminLayout).toContain("WorkspaceShell")
    expect(adminLayout).toContain("/admin/audit")
    expect(overview).toContain("activePropertyPublicId")
    expect(overview).toContain('dashboardBffApi.getAdminDashboard("command")')
    expect(overview).toContain("BentoKpiCard")
    expect(overview).toContain("FloorRoomGrid")
    expect(overview).toContain("EnterpriseDataTable")
    expect(analytics).toContain('dashboardBffApi.getAdminDashboard("analytics")')
    expect(adminPage).toContain('router.replace("/admin/audit")')
  })

  it("provides RFC-4180 CSV escaping with OWASP formula-injection neutralization", () => {
    expect(escapeCsvCell(null)).toBe("")
    expect(escapeCsvCell(undefined)).toBe("")
    expect(escapeCsvCell("Overlook Suite")).toBe("Overlook Suite")
    expect(escapeCsvCell('Room "101", Alpine')).toBe('"Room ""101"", Alpine"')
    expect(escapeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0")
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)")
    expect(escapeCsvCell("-100")).toBe("'-100")
    expect(escapeCsvCell("@evil")).toBe("'@evil")

    const csv = buildCsvContent(
      ["Ref", "Guest"],
      [["019D3A1F", 'Dubois, "Charlotte"']],
    )
    expect(csv).toBe('\uFEFFRef,Guest\r\n019D3A1F,"Dubois, ""Charlotte"""')
  })

  it("defines a harmonized 7-color DS-001 palette and semantic chart colors", () => {
    expect(DS_CHART_PALETTE).toHaveLength(7)
    expect(getSemanticChartColor("CONFIRMED")).toBe("#34D399")
    expect(getSemanticChartColor("CANCELLED")).toBe("#FB7185")
    expect(getSemanticChartColor("CLAWBACK")).toBe("#FB7185")
    expect(getSemanticChartColor("5★")).toBe("#34D399")
    expect(getSemanticChartColor("1★")).toBe("#FB7185")
    expect(getSemanticChartColor("PRIVILEGED ROLES")).toBe("#A78BFA")
    expect(getSemanticChartColor("OPERATIONAL STAFF")).toBe("#60A5FA")
    expect(getSemanticChartColor("CUSTOM_SUITE_TIER", 2)).toBe(DS_CHART_PALETTE[2])
  })

  it("wires staff-to-manager loop across Housekeeping ShiftCalendar, Leave shell, and unified Workforce Hub", () => {
    const housekeeping = readFrontendFile("app/employee/housekeeping/page.tsx")
    const leavePage = readFrontendFile("app/employee/leave/page.tsx")
    const employeesHub = readFrontendFile("app/admin/employees/page.tsx")
    const announcementsPanel = readFrontendFile("components/admin/announcements-panel.tsx")
    const adminLayout = readFrontendFile("components/admin/admin-layout.tsx")
    const composer = readFrontendFile("lib/bff/dashboard-composer.ts")

    expect(housekeeping).toContain("dashboardBffApi.getStaffDashboard()")
    expect(composer).toContain("/api/employee/tasks")
    expect(composer).toContain("/api/employee/shifts")
    expect(composer).toContain("/api/employee/leave-requests")
    expect(housekeeping).toContain("employeeApi.updateTask")
    expect(housekeeping).toContain("<ShiftCalendar")
    expect(leavePage).toContain("<StaffWorkspaceShell")
    expect(employeesHub).toContain("<EmployeeManagement")
    expect(employeesHub).toContain("<AdminTaskManagement")
    expect(employeesHub).toContain("<AdminShiftManagement")
    expect(employeesHub).toContain("<AdminLeaveManagement")
    expect(employeesHub).toContain("<AdminAnnouncementsPanel")
    expect(announcementsPanel).toContain("createAnnouncement")
    expect(announcementsPanel).toContain("addReply")
    expect(announcementsPanel).toContain("targetDepartment")
    expect(adminLayout).toContain("/admin/employees")
    expect(adminLayout).not.toContain("/admin/leave")
    expect(adminLayout).not.toContain("/admin/announcements")
  })
})

describe("P4-W4-T02 7-State Operational Room Machine Contracts", () => {
  it("resolves all 7 operational statuses and normalizes casing/whitespace with coarse fallbacks", () => {
    const sevenStates = ["VD", "VC", "INS", "OC", "OD", "OOO", "OOS"] as const
    for (const code of sevenStates) {
      expect(resolveOperationalStatus({ operationalStatus: code, status: "AVAILABLE" })).toBe(code)
    }
    expect(resolveOperationalStatus({ operationalStatus: " vd ", status: "AVAILABLE" })).toBe("VD")
    expect(resolveOperationalStatus({ operationalStatus: "oos", status: "OUT_OF_SERVICE" })).toBe("OOS")

    // Fallbacks when operationalStatus is null, omitted, or unknown
    expect(resolveOperationalStatus({ operationalStatus: null, status: "OCCUPIED" })).toBe("OC")
    expect(resolveOperationalStatus({ operationalStatus: undefined, status: "OUT_OF_SERVICE" })).toBe("OOO")
    expect(resolveOperationalStatus({ operationalStatus: "UNKNOWN", status: "AVAILABLE" })).toBe("INS")
    expect(resolveOperationalStatus({})).toBe("INS")
  })

  it("validates RoomItemSchema with 7-state fields present or nullish/omitted", () => {
    const operational = RoomItemSchema.safeParse({
      publicId: "019d3a1f-0000-7000-8000-000000000001",
      number: "101",
      roomType: "DELUXE",
      status: "AVAILABLE",
      operationalStatus: "VC",
      allowedNextStatuses: ["INS", "OOO", "OOS"],
    })
    expect(operational.success).toBe(true)
    if (operational.success) {
      expect(operational.data.operationalStatus).toBe("VC")
      expect(operational.data.allowedNextStatuses).toEqual(["INS", "OOO", "OOS"])
    }

    const publicNullish = RoomItemSchema.safeParse({
      publicId: "019d3a1f-0000-7000-8000-000000000002",
      number: "204",
      operationalStatus: null,
      allowedNextStatuses: null,
    })
    expect(publicNullish.success).toBe(true)

    const omitted = RoomItemSchema.safeParse({
      publicId: "019d3a1f-0000-7000-8000-000000000003",
    })
    expect(omitted.success).toBe(true)
  })

  it("enforces zero coarse status bypasses and clean auto-refresh contracts", () => {
    const roomMgmt = readFrontendFile("components/admin/room-management.tsx")
    expect(roomMgmt).toContain("roomOperationalApi.transitionStatus")
    expect(roomMgmt).toContain("roomOperationalApi.runStayoverRollover")
    expect(roomMgmt).not.toContain("ADMIN_ROOMS.DELETE")
    expect(roomMgmt).not.toContain("apiClient.delete(")
    expect(roomMgmt).toContain("status: selectedRoom.status")
    expect(roomMgmt).toContain("getStatusBadgeMeta")

    const frontDesk = readFrontendFile("app/employee/front-desk/page.tsx")
    expect(frontDesk).toContain("visibilitychange")
    expect(frontDesk).not.toContain('window.addEventListener("focus"')
    expect(frontDesk).toContain("selectedRoomId")
    expect(frontDesk).toContain("RoomStatusHistoryModal")

    const historyModal = readFrontendFile("components/room/room-status-history-modal.tsx")
    expect(historyModal).not.toContain("setLoading(true)")

    // Public guest pages must never leak internal housekeeping/operational codes
    const publicRooms = readFrontendFile("app/rooms/page.tsx")
    const publicRoomDetail = readFrontendFile("app/rooms/[id]/page.tsx")
    expect(publicRooms).not.toContain("operationalStatus")
    expect(publicRooms).not.toContain("allowedNextStatuses")
    expect(publicRoomDetail).not.toContain("operationalStatus")
    expect(publicRoomDetail).not.toContain("allowedNextStatuses")
  })
})

describe("P4-W4-T03 ABS Attributes, Connecting Rooms & Virtual Suites Contracts", () => {
  it("validates RoomItemSchema with attributes array, null, or omitted", () => {
    const withAttributes = RoomItemSchema.safeParse({
      publicId: "019d3a1f-0000-7000-8000-000000000010",
      number: "101",
      roomType: "DELUXE",
      attributes: [
        {
          publicId: "019d3a1f-0000-7000-8000-0000000000aa",
          code: "ALPINE_VIEW",
          name: "Alpine View",
          category: "VIEW",
          supplementPrice: 35,
          currency: "EUR",
          iconKey: "mountain",
        },
      ],
    })
    expect(withAttributes.success).toBe(true)
    if (withAttributes.success) {
      expect(withAttributes.data.attributes).toHaveLength(1)
      expect(withAttributes.data.attributes?.[0]?.code).toBe("ALPINE_VIEW")
    }

    const withNull = RoomItemSchema.safeParse({
      publicId: "019d3a1f-0000-7000-8000-000000000011",
      attributes: null,
    })
    expect(withNull.success).toBe(true)

    const omitted = RoomItemSchema.safeParse({
      publicId: "019d3a1f-0000-7000-8000-000000000012",
    })
    expect(omitted.success).toBe(true)
  })

  it("enforces SUPER_ADMIN-only mutations on global room attributes and wires URL-synced admin tabs", () => {
    const allowlist = readFrontendFile("lib/bff/proxy-allowlist.ts")
    expect(allowlist).toContain('"/api/room-attributes"')
    expect(allowlist).toContain('"/api/virtual-suites"')

    const attrPanel = readFrontendFile("components/admin/room-attributes-panel.tsx")
    expect(attrPanel).toContain('normalizeRoleForDisplay(user?.role) === "SUPER_ADMIN"')
    expect(attrPanel).toContain("if (saving || !isSuperAdmin) return")
    expect(attrPanel).toContain("if (!deleteTarget || saving || !isSuperAdmin) return")

    const roomMgmt = readFrontendFile("components/admin/room-management.tsx")
    expect(roomMgmt).toContain("useSearchParams")
    expect(roomMgmt).toContain("<RoomAttributesPanel")
    expect(roomMgmt).toContain("<RoomConnectionsPanel")
    expect(roomMgmt).toContain("<VirtualSuitesPanel")
    expect(roomMgmt).toContain("roomMerchandisingApi.replaceRoomAttributes")
    expect(roomMgmt).toContain("roomMerchandisingApi.listAttributes")
  })

  it("wires ABS filtering, connecting rooms, and virtual suites on public guest routes with zero operational status leakage", () => {
    const roomSearch = readFrontendFile("components/room-search.tsx")
    expect(roomSearch).toContain("roomMerchandisingApi")
    expect(roomSearch).toContain("listAttributes")
    expect(roomSearch).toContain("listVirtualSuites")
    expect(roomSearch).toContain('qs.set("attributes"')
    expect(roomSearch).toContain('aria-label="Open suite filters"')
    expect(roomSearch).toContain("Filter Suites")
    expect(roomSearch).toContain("Deluxe")
    expect(roomSearch).not.toContain("operationalStatus")
    expect(roomSearch).not.toContain("allowedNextStatuses")

    const roomDetail = readFrontendFile("app/rooms/[id]/page.tsx")
    expect(roomDetail).toContain("getRoomConnections")
    expect(roomDetail).toContain("getRoomVirtualSuites")
    expect(roomDetail).toContain("Connecting rooms")
    expect(roomDetail).not.toContain("Sparkles")
    expect(roomDetail).not.toContain("operationalStatus")
    expect(roomDetail).not.toContain("allowedNextStatuses")
  })

  it("enforces merchandising RBAC, DTO pattern guards, batched connections, and race-free search filters", () => {
    const roomMgmt = readFrontendFile("components/admin/room-management.tsx")
    expect(roomMgmt).toContain("canManageMerchandising")
    expect(roomMgmt).toContain("canEdit={canManageMerchandising}")
    expect(roomMgmt).toContain("roomsLoading={loading}")
    expect(roomMgmt).not.toContain("canEdit={canMutateRooms}")

    const attrPanel = readFrontendFile("components/admin/room-attributes-panel.tsx")
    expect(attrPanel).toContain("CODE_RE")
    expect(attrPanel).toContain("CURRENCY_RE")

    const virtualPanel = readFrontendFile("components/admin/virtual-suites-panel.tsx")
    expect(virtualPanel).toContain("CODE_RE")
    expect(virtualPanel).toContain("CURRENCY_RE")
    expect(virtualPanel).toContain("MAX_VIRTUAL_SUITE_ROOMS")
    expect(virtualPanel).toContain("/rooms/employee/search?size=200&propertyPublicId=")

    const connPanel = readFrontendFile("components/admin/room-connections-panel.tsx")
    expect(connPanel).toContain("fetchConnectionsBatched")
    expect(connPanel).toContain("effectiveSourceId")
    expect(connPanel).toContain("effectiveTargetId")

    const roomSearch = readFrontendFile("components/room-search.tsx")
    expect(roomSearch).toContain("requestSeqRef")
    expect(roomSearch).toContain("filteredSuites.filter((suite) => suite.price <= parsedMax)")
    expect(roomSearch).toContain("formatSuiteComponents")
    expect(roomSearch).toContain("resolvePrimaryRoomImage(room)")
  })

  it("wires P4-W4-T04 rich room media schemas, API client, guest gallery, and RBAC-gated manager", () => {
    const schemas = readFrontendFile("lib/bff/dashboard-schemas.ts")
    expect(schemas).toContain("export const RoomPhotoSummarySchema")
    expect(schemas).toContain("photos: z.array(RoomPhotoSummarySchema).nullish()")

    const api = readFrontendFile("lib/api.ts")
    expect(api).toContain("export const roomMediaApi")
    expect(api).toContain("REORDER: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}/photos/reorder`")
    expect(api).toContain("encodeURIComponent(photoId)")
    expect(api).toContain("listPhotos")
    expect(api).toContain("addPhoto")
    expect(api).toContain("updatePhoto")
    expect(api).toContain("reorderPhotos")
    expect(api).toContain("deletePhoto")

    const guestGallery = readFrontendFile("components/room/room-photo-gallery.tsx")
    expect(guestGallery).toContain("getRenderableGalleryPhotos")
    expect(guestGallery).toContain("isSafeRoomMediaUrl(photo.photoUrl, photo.photoType)")
    expect(guestGallery).toContain('referrerPolicy="no-referrer"')
    expect(guestGallery).not.toContain("operationalStatus")
    expect(guestGallery).not.toContain("allowedNextStatuses")

    const roomDetail = readFrontendFile("app/rooms/[id]/page.tsx")
    expect(roomDetail).toContain("<RoomPhotoGallery")

    const managerModal = readFrontendFile("components/admin/room-gallery-manager-modal.tsx")
    expect(managerModal).toContain("roomMediaApi.listPhotos(roomPublicId, true)")
    expect(managerModal).toContain("isSafeRoomMediaUrl")
    expect(managerModal).toContain("isLocalHotelMediaPath")
    expect(managerModal).toContain("CONTROL_CHAR_RE")
    expect(managerModal).toContain("isMutating")
    expect(managerModal).toContain("brokenUrls")
    expect(managerModal).toContain('referrerPolicy="no-referrer"')
    expect(managerModal).toContain("roomMediaApi.reorderPhotos")
    expect(managerModal).toContain("Read-Only")

    const roomMgmt = readFrontendFile("components/admin/room-management.tsx")
    expect(roomMgmt).toContain("<RoomGalleryManagerModal")
    expect(roomMgmt).toContain("canEdit={canManageMerchandising}")
    expect(roomMgmt).toContain("resolvePrimaryRoomImage")
  })
})
