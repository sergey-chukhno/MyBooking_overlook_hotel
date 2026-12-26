"use client"

import { useAuth, useIsClient, useIsEmployee, useIsAdmin, type UserRole } from '@/components/auth-provider'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { COMPONENT_TEMPLATES } from '@/lib/style-constants'
import { getDefaultWorkspacePath, getRoleLabel, normalizeRoleForDisplay } from '@/lib/rbac'

interface ProtectedRouteProps {
  children: ReactNode
  requiredRole?: UserRole
  fallbackPath?: string
  showLoading?: boolean
}

function AuthLoading() {
  return (
    <div className={COMPONENT_TEMPLATES.pageContainer}>
      <div className={COMPONENT_TEMPLATES.pageContent}>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[var(--accent-copper)] mx-auto mb-4" />
            <p className="text-sm text-muted-foreground">Authenticating...</p>
          </div>
        </div>
      </div>
    </div>
  )
}

function Unauthorized({
  requiredRole,
  fallbackPath,
  isUnauthenticated = false,
}: {
  requiredRole?: string
  fallbackPath?: string
  isUnauthenticated?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()

  const targetPath =
    isUnauthenticated && fallbackPath === '/login' && pathname && pathname.startsWith('/') && pathname !== '/login'
      ? `/login?returnTo=${encodeURIComponent(pathname)}`
      : fallbackPath || '/login'

  useEffect(() => {
    if (fallbackPath) {
      router.push(targetPath)
    }
  }, [router, fallbackPath, targetPath])

  return (
    <div className={COMPONENT_TEMPLATES.pageContainer}>
      <div className={COMPONENT_TEMPLATES.pageContent}>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="ds-3d-card rounded-[24px] p-8 max-w-md w-full text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-copper)]/12 text-[var(--accent-copper)]">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="font-display text-2xl font-bold text-foreground">
              {isUnauthenticated ? 'Sign In Required' : 'Access Denied'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isUnauthenticated
                ? 'Please sign in with your Overlook account to continue.'
                : requiredRole
                  ? `This page requires ${getRoleLabel(requiredRole)} access.`
                  : 'You do not have permission to view this page.'}
            </p>
            <button
              type="button"
              onClick={() => router.push(targetPath)}
              className="ds-3d-copper-btn border-0 px-5 py-2.5 rounded-xl text-sm font-semibold"
            >
              {!isUnauthenticated && fallbackPath && fallbackPath !== '/login'
                ? 'Go to My Workspace'
                : 'Continue to Sign In'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ProtectedRoute({
  children,
  requiredRole,
  fallbackPath = '/login',
  showLoading = true,
}: ProtectedRouteProps) {
  const { user, isAuthenticated, isLoading } = useAuth()
  const isClient = useIsClient()
  const isEmployee = useIsEmployee()
  const isAdmin = useIsAdmin()

  if (isLoading && showLoading) {
    return <AuthLoading />
  }

  if (!isAuthenticated) {
    return <Unauthorized fallbackPath={fallbackPath} isUnauthenticated />
  }

  if (requiredRole) {
    const hasRequiredRole =
      (requiredRole === 'CLIENT' && isClient) ||
      (requiredRole === 'EMPLOYEE' && isEmployee) ||
      (requiredRole === 'ADMIN' && isAdmin) ||
      (requiredRole !== 'CLIENT' &&
        requiredRole !== 'EMPLOYEE' &&
        requiredRole !== 'ADMIN' &&
        normalizeRoleForDisplay(user?.role) === normalizeRoleForDisplay(requiredRole))

    if (!hasRequiredRole) {
      const workspaceFallback =
        fallbackPath === '/login' ? getDefaultWorkspacePath(user?.role) : fallbackPath
      return <Unauthorized requiredRole={requiredRole} fallbackPath={workspaceFallback} />
    }
  }

  return <>{children}</>
}

export function ClientRoute({ children, fallbackPath }: { children: ReactNode; fallbackPath?: string }) {
  return (
    <ProtectedRoute requiredRole="CLIENT" fallbackPath={fallbackPath}>
      {children}
    </ProtectedRoute>
  )
}

export function EmployeeRoute({ children, fallbackPath }: { children: ReactNode; fallbackPath?: string }) {
  return (
    <ProtectedRoute requiredRole="EMPLOYEE" fallbackPath={fallbackPath}>
      {children}
    </ProtectedRoute>
  )
}

export function AdminRoute({ children, fallbackPath }: { children: ReactNode; fallbackPath?: string }) {
  return (
    <ProtectedRoute requiredRole="ADMIN" fallbackPath={fallbackPath}>
      {children}
    </ProtectedRoute>
  )
}

export function withAuth<T extends object>(
  Component: React.ComponentType<T>,
  requiredRole?: UserRole,
) {
  return function AuthenticatedComponent(props: T) {
    return (
      <ProtectedRoute requiredRole={requiredRole}>
        <Component {...props} />
      </ProtectedRoute>
    )
  }
}
