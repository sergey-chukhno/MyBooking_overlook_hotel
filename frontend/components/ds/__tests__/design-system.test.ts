import { describe, expect, it } from "vitest"
import { getCommandDestinationsForRole } from "../command-palette"
import { getStatusBadgeMeta } from "../status-badge"
import { translate } from "@/lib/i18n"

describe("Design System DS-001 primitives", () => {
  describe("StatusBadge metadata registry", () => {
    it("resolves all 7 hospitality room status machine codes accurately", () => {
      expect(getStatusBadgeMeta("VD")).toEqual({
        code: "VD",
        label: "Vacant Dirty",
        tone: "amber",
      })
      expect(getStatusBadgeMeta("VC")).toEqual({
        code: "VC",
        label: "Vacant Clean",
        tone: "emerald",
      })
      expect(getStatusBadgeMeta("INS")).toEqual({
        code: "INS",
        label: "Inspected",
        tone: "sky",
      })
      expect(getStatusBadgeMeta("OC")).toEqual({
        code: "OC",
        label: "Occupied Clean",
        tone: "slate",
      })
      expect(getStatusBadgeMeta("OD")).toEqual({
        code: "OD",
        label: "Occupied Dirty",
        tone: "amber",
      })
      expect(getStatusBadgeMeta("OOO")).toEqual({
        code: "OOO",
        label: "Out of Order",
        tone: "rose",
      })
      expect(getStatusBadgeMeta("OOS")).toEqual({
        code: "OOS",
        label: "Out of Service",
        tone: "rose",
      })
    })

    it("resolves backend availability, loyalty clawback, compliance, and unknown fallbacks", () => {
      expect(getStatusBadgeMeta("available").tone).toBe("emerald")
      expect(getStatusBadgeMeta("out-of-service").code).toBe("OUT_OF_SERVICE")
      expect(getStatusBadgeMeta("CLAWBACK")).toEqual({
        code: "CLAWBACK",
        label: "Clawback",
        tone: "rose",
      })
      expect(getStatusBadgeMeta("READ_ONLY")).toEqual({
        code: "READ_ONLY",
        label: "Read-Only",
        tone: "gold",
      })
      expect(getStatusBadgeMeta("custom_pending_state")).toEqual({
        code: "CUSTOM_PENDING_STATE",
        label: "custom pending state",
        tone: "slate",
      })
      expect(getStatusBadgeMeta(null).code).toBe("UNKNOWN")
    })
  })

  describe("i18n EN / FR translation helper", () => {
    it("translates navigation and shell labels in English and French", () => {
      expect(translate("en", "nav.dashboard")).toBe("Dashboard")
      expect(translate("fr", "nav.dashboard")).toBe("Tableau de bord")
      expect(translate("fr", "nav.audit")).toBe("Audit & Conformité")
      expect(translate("fr", "table.retry")).toBe("Réessayer")
    })

    it("falls back cleanly to custom fallback or key for unknown keys", () => {
      expect(translate("fr", "unknown.key", "Custom Fallback")).toBe("Custom Fallback")
      expect(translate("en", "unknown.key")).toBe("unknown.key")
    })
  })

  describe("CommandPalette RBAC destination filtering", () => {
    it("grants SUPER_ADMIN full workspace and operational destinations", () => {
      const hrefs = getCommandDestinationsForRole("SUPER_ADMIN").map((d) => d.href)
      expect(hrefs).toContain("/admin")
      expect(hrefs).toContain("/admin/users")
      expect(hrefs).toContain("/admin/settings")
      expect(hrefs).toContain("/employee/front-desk")
      expect(hrefs).toContain("/employee/bookings")
      expect(hrefs).not.toContain("/my-reservations")
    })

    it("restricts AUDITOR to dedicated read-only audit & financial inspection routes", () => {
      const hrefs = getCommandDestinationsForRole("AUDITOR").map((d) => d.href)
      expect(hrefs).toContain("/admin/audit")
      expect(hrefs).toContain("/admin/analytics")
      expect(hrefs).toContain("/admin/users")
      expect(hrefs).toContain("/admin/reservations")
      expect(hrefs).toContain("/admin/loyalty")
      expect(hrefs).not.toContain("/admin/settings")
      expect(hrefs).not.toContain("/admin/rooms")
      expect(hrefs).not.toContain("/employee/housekeeping")
      expect(hrefs).not.toContain("/employee/front-desk")
    })

    it("restricts HOUSEKEEPING to housekeeping & operations routes and excludes admin & front-desk bookings", () => {
      const hrefs = getCommandDestinationsForRole("HOUSEKEEPING").map((d) => d.href)
      expect(hrefs).toContain("/employee/housekeeping")
      expect(hrefs).toContain("/employee/rooms")
      expect(hrefs).toContain("/employee/announcements")
      expect(hrefs).not.toContain("/admin")
      expect(hrefs).not.toContain("/admin/users")
      expect(hrefs).not.toContain("/employee/bookings")
    })

    it("grants FRONT_DESK front-desk workspace plus employee bookings without admin user management", () => {
      const hrefs = getCommandDestinationsForRole("FRONT_DESK").map((d) => d.href)
      expect(hrefs).toContain("/employee/front-desk")
      expect(hrefs).toContain("/employee/bookings")
      expect(hrefs).not.toContain("/admin/users")
      expect(hrefs).not.toContain("/admin/settings")
    })

    it("restricts CLIENT to guest portal routes only", () => {
      const hrefs = getCommandDestinationsForRole("CLIENT").map((d) => d.href)
      expect(hrefs).toEqual(["/rooms", "/my-reservations", "/my-loyalty", "/profile"])
    })
  })
})
