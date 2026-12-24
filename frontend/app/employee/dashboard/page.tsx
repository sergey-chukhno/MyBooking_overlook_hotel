"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import { ProtectedRoute } from "@/components/protected-route"
import { getDefaultWorkspacePath } from "@/lib/rbac"

export default function EmployeeDashboardPage() {
  const { user, isLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && user) {
      const target = getDefaultWorkspacePath(user.role)
      router.replace(target === "/employee/dashboard" ? "/employee/front-desk" : target)
    }
  }, [isLoading, router, user])

  return (
    <ProtectedRoute requiredRole="EMPLOYEE">
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Redirecting to your workspace...
      </div>
    </ProtectedRoute>
  )
}
