"use client"

import { useMemo } from "react"
import { usePathname } from "next/navigation"
import {
  BedDouble,
  Bell,
  CalendarCheck2,
  ClipboardList,
  Wrench,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  WorkspaceShell,
  type WorkspaceNavGroup,
  type WorkspaceNavItem,
} from "@/components/ds"
import { useLocale } from "@/lib/i18n"
import {
  canAccessEmployeeBookings,
  getRoleLabel,
  normalizeRoleForDisplay,
} from "@/lib/rbac"

interface StaffWorkspaceShellProps {
  title: string
  subtitle?: string
  headerActions?: React.ReactNode
  children: React.ReactNode
}

export function StaffWorkspaceShell({
  title,
  subtitle,
  headerActions,
  children,
}: StaffWorkspaceShellProps) {
  const pathname = usePathname()
  const { user, properties, logout } = useAuth()
  const { locale, t } = useLocale()

  const role = user?.role
  const canonicalRole = normalizeRoleForDisplay(role)
  const isMaintenance = canonicalRole === "MAINTENANCE"
  const canFrontDesk = canAccessEmployeeBookings(role)

  const navGroups: WorkspaceNavGroup[] = useMemo(() => {
    const primaryItems: WorkspaceNavItem[] = []

    if (canFrontDesk) {
      primaryItems.push({
        id: "staff-front-desk",
        label: t("nav.frontDesk"),
        href: "/employee/front-desk",
        icon: <CalendarCheck2 className="h-4 w-4" />,
      })
    }

    primaryItems.push({
      id: "staff-housekeeping",
      label: isMaintenance
        ? locale === "fr"
          ? "Maintenance"
          : "Engineering"
        : t("nav.housekeeping"),
      href: "/employee/housekeeping",
      icon: isMaintenance ? <Wrench className="h-4 w-4" /> : <BedDouble className="h-4 w-4" />,
    })

    const teamItems: WorkspaceNavItem[] = [
      {
        id: "staff-announcements",
        label: t("nav.announcements"),
        href: "/employee/announcements",
        icon: <Bell className="h-4 w-4" />,
      },
      {
        id: "staff-leave",
        label: t("nav.leave"),
        href: "/employee/leave",
        icon: <ClipboardList className="h-4 w-4" />,
      },
    ]

    return [
      {
        label: locale === "fr" ? "Opérations" : "Operations",
        items: primaryItems,
      },
      {
        label: locale === "fr" ? "Équipe" : "Team",
        items: teamItems,
      },
    ]
  }, [canFrontDesk, isMaintenance, locale, t])

  const displayName =
    user?.firstName || user?.lastName
      ? `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim()
      : getRoleLabel(role)

  const liveStatusLabel =
    properties.length > 0
      ? locale === "fr"
        ? `EN DIRECT · ${properties.length} ${properties.length === 1 ? "HÔTEL" : "HÔTELS"}`
        : `LIVE · ${properties.length} ${properties.length === 1 ? "PROPERTY" : "PROPERTIES"}`
      : undefined

  return (
    <WorkspaceShell
      title={title}
      subtitle={subtitle}
      navGroups={navGroups}
      activeHref={pathname}
      userName={displayName}
      userEmail={user?.email}
      userRole={role}
      showPropertySwitcher
      liveStatusLabel={liveStatusLabel}
      onLogout={() => void logout()}
      headerActions={headerActions}
    >
      {children}
    </WorkspaceShell>
  )
}
