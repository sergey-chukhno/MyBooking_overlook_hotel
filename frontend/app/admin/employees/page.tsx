"use client"

import { AdminLayout } from '@/components/admin/admin-layout'
import { EmployeeManagement } from '@/components/admin/employee-management'
import { ProtectedRoute } from '@/components/protected-route'

export default function AdminEmployeesPage() {
  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminLayout>
        <EmployeeManagement />
      </AdminLayout>
    </ProtectedRoute>
  )
}
