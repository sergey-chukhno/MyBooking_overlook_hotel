"use client"

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"
import { setCsrfToken } from "@/lib/csrf-memory"
import { setActivePropertyId } from "@/lib/property-memory"
import type { PropertySummary } from "@/lib/api"
import {
  canAccessAdminConsole,
  canAccessEmployeeConsole,
  canSwitchProperties,
  isClientRole,
  normalizeRoleForDisplay,
  type UserRole,
} from "@/lib/rbac"

export type { UserRole }

export interface AuthUser {
  publicId: string
  email: string
  firstName: string
  lastName: string
  role: UserRole
  department?: string
  phone?: string
  address?: string
  birthDate?: string
  dateOfBirth?: string
  city?: string
  country?: string
  postalCode?: string
  createdAt?: string
  updatedAt?: string
}

interface AuthContextType {
  user: AuthUser | null
  csrfToken: string | null
  properties: PropertySummary[]
  activePropertyPublicId: string | null
  setActivePropertyPublicId: (publicId: string | null) => void
  isLoading: boolean
  isAuthenticated: boolean
  login: (returnTo?: string) => void
  register: (returnTo?: string) => void
  logout: () => Promise<void>
  refreshAuth: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [csrfToken, setLocalCsrfToken] = useState<string | null>(null)
  const [properties, setProperties] = useState<PropertySummary[]>([])
  const [activePropertyPublicId, setActivePropertyPublicIdState] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const setActivePropertyPublicId = useCallback((publicId: string | null) => {
    setActivePropertyPublicIdState(publicId)
    setActivePropertyId(publicId)
  }, [])

  const clearAuthState = useCallback(() => {
    setUser(null)
    setLocalCsrfToken(null)
    setCsrfToken(null)
    setProperties([])
    setActivePropertyPublicIdState(null)
    setActivePropertyId(null)
  }, [])

  const refreshAuth = useCallback(async () => {
    setIsLoading(true)
    try {
      const sessionRes = await fetch("/api/auth/session", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      })

      if (!sessionRes.ok) {
        clearAuthState()
        return
      }

      const sessionData = (await sessionRes.json()) as {
        authenticated?: boolean
        csrfToken?: string
      }

      if (!sessionData.authenticated || !sessionData.csrfToken) {
        clearAuthState()
        return
      }

      setLocalCsrfToken(sessionData.csrfToken)
      setCsrfToken(sessionData.csrfToken)

      const meRes = await fetch("/api/bff/auth/me", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      })

      if (!meRes.ok) {
        clearAuthState()
        return
      }

      const profile = (await meRes.json()) as AuthUser
      setUser(profile)

      if (canSwitchProperties(profile.role)) {
        try {
          const propsRes = await fetch("/api/bff/properties/mine", {
            method: "GET",
            credentials: "include",
            cache: "no-store",
          })
          if (propsRes.ok) {
            const loadedProps = (await propsRes.json()) as PropertySummary[]
            const activeList = Array.isArray(loadedProps)
              ? loadedProps.filter((p) => p.active !== false)
              : []
            setProperties(activeList)
            if (activeList.length > 0) {
              setActivePropertyPublicIdState((prev) => {
                const next =
                  prev && activeList.some((p) => p.publicId === prev)
                    ? prev
                    : activeList[0].publicId
                setActivePropertyId(next)
                return next
              })
            }
          }
        } catch {
          // Non-fatal: property switcher remains hidden if properties fail to load
        }
      } else {
        setProperties([])
        setActivePropertyPublicId(null)
      }
    } catch {
      clearAuthState()
    } finally {
      setIsLoading(false)
    }
  }, [clearAuthState])

  useEffect(() => {
    void refreshAuth()
  }, [refreshAuth])

  const login = useCallback((returnTo = "/rooms") => {
    const url = `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`
    window.location.assign(url)
  }, [])

  const register = useCallback((returnTo = "/rooms") => {
    const url = `/api/auth/login?screen_hint=register&returnTo=${encodeURIComponent(returnTo)}`
    window.location.assign(url)
  }, [])

  const logout = useCallback(async () => {
    const token = csrfToken
    clearAuthState()

    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: token ? { "X-CSRF-Token": token } : undefined,
      })

      if (res.ok) {
        const data = (await res.json()) as { logoutUrl?: string }
        if (data.logoutUrl) {
          window.location.assign(data.logoutUrl)
          return
        }
      }
    } catch {
      // Fallback to local login page if BFF logout call fails
    }

    window.location.assign("/login")
  }, [csrfToken, clearAuthState])

  return (
    <AuthContext.Provider
      value={{
        user,
        csrfToken,
        properties,
        activePropertyPublicId,
        setActivePropertyPublicId,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        refreshAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}

export function useHasRole(role: UserRole): boolean {
  const { user, isAuthenticated } = useAuth()
  if (!isAuthenticated || !user) {
    return false
  }
  return (
    user.role === role ||
    normalizeRoleForDisplay(user.role) === normalizeRoleForDisplay(role)
  )
}

export function useIsClient(): boolean {
  const { user, isAuthenticated } = useAuth()
  return isAuthenticated && isClientRole(user?.role)
}

export function useIsEmployee(): boolean {
  const { user, isAuthenticated } = useAuth()
  return isAuthenticated && canAccessEmployeeConsole(user?.role)
}

export function useIsAdmin(): boolean {
  const { user, isAuthenticated } = useAuth()
  return isAuthenticated && canAccessAdminConsole(user?.role)
}
