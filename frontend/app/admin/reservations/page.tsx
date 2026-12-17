"use client"

import { AdminLayout } from '@/components/admin/admin-layout'
import { ReservationManagement } from '@/components/admin/reservation-management'
import { ProtectedRoute } from '@/components/protected-route'

export default function AdminReservationsPage() {
  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminLayout>
        <ReservationManagement />
      </AdminLayout>
    </ProtectedRoute>
  )
}
