"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import { ProtectedRoute } from "@/components/protected-route"

export default function EmployeeBookingsPage() {
  const { user, isLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && user) {
      router.replace("/employee/front-desk")
    }
  }, [isLoading, router, user])

  return (
    <ProtectedRoute requiredRole="EMPLOYEE">
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Opening Front Desk Arrivals & Dispatch Desk...
      </div>
    </ProtectedRoute>
  )
}
