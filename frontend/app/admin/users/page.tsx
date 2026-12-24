"use client"

import { UserManagement } from '@/components/admin/user-management'
import { ProtectedRoute } from '@/components/protected-route'

export default function AdminUsersPage() {
  return (
    <ProtectedRoute requiredRole="ADMIN">
      <UserManagement />
    </ProtectedRoute>
  )
}
