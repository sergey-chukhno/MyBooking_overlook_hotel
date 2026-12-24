"use client"

import { ReservationManagement } from '@/components/admin/reservation-management'
import { ProtectedRoute } from '@/components/protected-route'

export default function AdminReservationsPage() {
  return (
    <ProtectedRoute requiredRole="ADMIN">
      <ReservationManagement />
    </ProtectedRoute>
  )
}
