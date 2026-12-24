"use client"

import { useCallback, useEffect, useState } from "react"
import { CalendarClock, ClipboardCheck, ClipboardList, Megaphone, Users } from "lucide-react"
import { AdminLayout } from "@/components/admin/admin-layout"
import { AdminAnnouncementsPanel } from "@/components/admin/announcements-panel"
import { EmployeeManagement } from "@/components/admin/employee-management"
import AdminLeaveManagement from "@/components/admin/leave-management"
import AdminShiftManagement from "@/components/admin/shift-management"
import AdminTaskManagement from "@/components/admin/task-management"
import { useAuth } from "@/components/auth-provider"
import { ProtectedRoute } from "@/components/protected-route"
import { adminLeaveApi } from "@/lib/api"
import { useLocale } from "@/lib/i18n"

type WorkforceTab = "roster" | "tasks" | "shifts" | "leave" | "announcements"

export default function AdminEmployeesPage() {
  const { activePropertyPublicId } = useAuth()
  const { locale } = useLocale()
  const [activeTab, setActiveTab] = useState<WorkforceTab>("roster")
  const [pendingLeaveCount, setPendingLeaveCount] = useState<number>(0)

  const refreshPendingCount = useCallback(async () => {
    try {
      const pending = await adminLeaveApi.getPendingLeaveRequests()
      setPendingLeaveCount((pending.content ?? []).length)
    } catch {
      setPendingLeaveCount(0)
    }
  }, [])

  useEffect(() => {
    void refreshPendingCount()
  }, [refreshPendingCount, activePropertyPublicId])

  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminLayout
        title={locale === "fr" ? "Équipe & Ressources Humaines" : "Workforce & HR"}
        subtitle={
          locale === "fr"
            ? "Personnel, tâches, quarts, validation des congés et annonces"
            : "Staff roster, task dispatch, shift scheduling, leave approvals, and announcements"
        }
      >
        <div className="space-y-6">
          {/* Unified Workforce Hub Tab Bar */}
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Workforce and HR sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "roster"}
              onClick={() => setActiveTab("roster")}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-xs font-semibold transition-all ${
                activeTab === "roster"
                  ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                  : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              {locale === "fr" ? "Personnel" : "Staff Roster"}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "tasks"}
              onClick={() => setActiveTab("tasks")}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-xs font-semibold transition-all ${
                activeTab === "tasks"
                  ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                  : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              {locale === "fr" ? "Tâches" : "Tasks"}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "shifts"}
              onClick={() => setActiveTab("shifts")}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-xs font-semibold transition-all ${
                activeTab === "shifts"
                  ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                  : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              {locale === "fr" ? "Quarts" : "Shifts"}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "leave"}
              onClick={() => setActiveTab("leave")}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-xs font-semibold transition-all ${
                activeTab === "leave"
                  ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                  : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              {locale === "fr" ? "Validation Congés" : "Leave Approvals"}
              {pendingLeaveCount > 0 && (
                <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                  {pendingLeaveCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "announcements"}
              onClick={() => setActiveTab("announcements")}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-xs font-semibold transition-all ${
                activeTab === "announcements"
                  ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                  : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Megaphone className="h-3.5 w-3.5" />
              {locale === "fr" ? "Annonces" : "Announcements"}
            </button>
          </div>

          {activeTab === "roster" && <EmployeeManagement />}
          {activeTab === "tasks" && <AdminTaskManagement />}
          {activeTab === "shifts" && <AdminShiftManagement />}
          {activeTab === "leave" && (
            <AdminLeaveManagement embedded onStatusUpdated={() => void refreshPendingCount()} />
          )}
          {activeTab === "announcements" && <AdminAnnouncementsPanel />}
        </div>
      </AdminLayout>
    </ProtectedRoute>
  )
}
