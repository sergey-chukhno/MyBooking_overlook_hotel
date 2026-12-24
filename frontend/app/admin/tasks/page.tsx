"use client"

import { AdminLayout } from "@/components/admin/admin-layout"
import { ProtectedRoute } from "@/components/protected-route"
import AdminTaskManagement from "@/components/admin/task-management"

export default function AdminTasksPage() {
  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminLayout
        title="Task Management"
        subtitle="Assign and monitor operational tasks across hotel departments"
      >
        <AdminTaskManagement />
      </AdminLayout>
    </ProtectedRoute>
  )
}
