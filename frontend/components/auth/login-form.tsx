"use client"

import { useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useAuth } from "@/components/auth-provider"
import { getDefaultWorkspacePath } from "@/lib/rbac"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Loader2, ShieldCheck } from "lucide-react"

interface LoginFormProps {
  redirectTo?: string
}

function isSafeRelativeReturnTo(value: string | null | undefined): value is string {
  return Boolean(
    value &&
      value.startsWith("/") &&
      !value.startsWith("//") &&
      !value.includes("\\") &&
      value !== "/login",
  )
}

export function LoginForm({ redirectTo }: LoginFormProps) {
  const { user, isAuthenticated, login, register, isLoading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const authError = searchParams?.get("error")
  const rawReturnTo = searchParams?.get("returnTo")

  // If an explicit ?returnTo= or prop is provided, return there after SSO.
  // Otherwise land back on /login where role-aware routing dispatches to the user's workspace
  // (e.g. /admin, /admin/audit, /employee/housekeeping, /employee/front-desk, or /rooms).
  const explicitTarget = isSafeRelativeReturnTo(rawReturnTo)
    ? rawReturnTo
    : isSafeRelativeReturnTo(redirectTo)
      ? redirectTo
      : null
  const ssoReturnTo = explicitTarget ?? "/login"

  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace(explicitTarget ?? getDefaultWorkspacePath(user.role))
    }
  }, [isLoading, isAuthenticated, user, router, explicitTarget])

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader className="text-center">
        <div className="flex justify-center mb-2">
          <ShieldCheck className="h-10 w-10 text-primary" />
        </div>
        <CardTitle className="text-2xl font-bold">Welcome Back</CardTitle>
        <CardDescription>
          Sign in securely with MyBooking Identity (Keycloak SSO)
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {authError && (
          <Alert variant="destructive">
            <AlertDescription>
              Authentication could not be completed. Please try signing in again.
            </AlertDescription>
          </Alert>
        )}

        <Button
          type="button"
          className="w-full"
          disabled={isLoading}
          onClick={() => login(ssoReturnTo)}
        >
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Checking session...
            </>
          ) : (
            "Continue to Sign In"
          )}
        </Button>

        <div className="mt-6 text-center text-sm">
          <span className="text-muted-foreground">Don&apos;t have an account? </span>
          <Button
            type="button"
            variant="link"
            className="p-0 h-auto font-normal"
            onClick={() => register(ssoReturnTo)}
          >
            Create an account
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
