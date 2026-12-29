"use client"

import { Suspense } from 'react'
import { AdminLayout } from '@/components/admin/admin-layout'
import { RoomManagement } from '@/components/admin/room-management'
import { ProtectedRoute } from '@/components/protected-route'

export default function AdminRoomsPage() {
  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminLayout>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-muted/50" />}>
          <RoomManagement />
        </Suspense>
      </AdminLayout>
    </ProtectedRoute>
  )
}
