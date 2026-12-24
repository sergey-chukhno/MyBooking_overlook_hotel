"use client"

import { StaffWorkspaceShell } from "@/components/employee/staff-workspace-shell"
import EmployeeLeaveRequests from "@/components/employee-leave-requests"
import { ProtectedRoute } from "@/components/protected-route"
import { useLocale } from "@/lib/i18n"

export default function EmployeeLeavePage() {
  const { locale } = useLocale()

  return (
    <ProtectedRoute requiredRole="EMPLOYEE">
      <StaffWorkspaceShell
        title={locale === "fr" ? "Demandes de Congés" : "Leave Requests"}
        subtitle={
          locale === "fr"
            ? "Soumettez vos demandes d'absence et suivez leur validation"
            : "Submit leave requests and track manager approvals"
        }
      >
        <EmployeeLeaveRequests />
      </StaffWorkspaceShell>
    </ProtectedRoute>
  )
}
