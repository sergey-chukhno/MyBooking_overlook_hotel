import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { DS_CHART_PALETTE, getSemanticChartColor } from "@/components/ds"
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
    expect(source).toContain("EnterpriseDataTable")
    expect(source).toContain("BentoKpiCard")

    // Zero mutating HTTP calls permitted in Compliance Audit Console
    expect(source).not.toMatch(/apiClient\.(post|put|patch|delete)\s*\(/i)
  })

  it("wires Housekeeping & Engineering Board (/employee/housekeeping) to real room search & status APIs", () => {
    const source = readFrontendFile("app/employee/housekeeping/page.tsx")
    expect(source).toContain("<ProtectedRoute")
    expect(source).toContain("<StaffWorkspaceShell")
    expect(source).toContain("activePropertyPublicId")
    expect(source).toContain("/rooms/employee/search")
    expect(source).toContain("/rooms/employee/${roomPublicId}/status")
    expect(source).toContain("FloorRoomGrid")
    expect(source).toContain("EnterpriseDataTable")
  })

  it("wires Front Desk Workspace (/employee/front-desk) to real employee reservation & room APIs", () => {
    const source = readFrontendFile("app/employee/front-desk/page.tsx")
    expect(source).toContain("<ProtectedRoute")
    expect(source).toContain("<StaffWorkspaceShell")
    expect(source).toContain("activePropertyPublicId")
    expect(source).toContain("/employee/reservations/search")
    expect(source).toContain("/rooms/employee/search")
    expect(source).toContain("/rooms/employee/${roomPublicId}/status")
    expect(source).toContain("Check In")
    expect(source).toContain("Check Out")
    expect(source).toContain("<ShiftCalendar")
    expect(source).toContain("FloorRoomGrid")
    expect(source).toContain("EnterpriseDataTable")
  })

  it("migrates Executive Admin Command Deck (/admin) and AdminLayout onto DS-001 WorkspaceShell", () => {
    const adminLayout = readFrontendFile("components/admin/admin-layout.tsx")
    const overview = readFrontendFile("components/admin/dashboard-overview.tsx")
    const adminPage = readFrontendFile("app/admin/page.tsx")

    expect(adminLayout).toContain("WorkspaceShell")
    expect(adminLayout).toContain("/admin/audit")
    expect(overview).toContain("activePropertyPublicId")
    expect(overview).toContain("BentoKpiCard")
    expect(overview).toContain("FloorRoomGrid")
    expect(overview).toContain("EnterpriseDataTable")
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

    expect(housekeeping).toContain("employeeApi.getTasks")
    expect(housekeeping).toContain("employeeApi.getShifts")
    expect(housekeeping).toContain("employeeApi.getLeaveRequests")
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
