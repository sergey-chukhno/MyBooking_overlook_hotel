"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import { ProtectedRoute } from "@/components/protected-route"

export default function EmployeeRoomsPage() {
  const { user, isLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && user) {
      router.replace("/employee/housekeeping")
    }
  }, [isLoading, router, user])

  return (
    <ProtectedRoute requiredRole="EMPLOYEE">
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Opening Housekeeping & Room Status Board...
      </div>
    </ProtectedRoute>
  )
}
