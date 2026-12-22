"use client"

import { useMemo } from "react"
import { usePathname } from "next/navigation"
import {
  Activity,
  BarChart3,
  BedDouble,
  CalendarDays,
  Gift,
  MessageSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  WorkspaceShell,
  type WorkspaceNavGroup,
  type WorkspaceNavItem,
} from "@/components/ds"
import { useLocale } from "@/lib/i18n"
import {
  canManageSettings,
  canViewAnalytics,
  canViewEmployees,
  canViewEvents,
  canViewFeedback,
  canViewLoyalty,
  canViewReservations,
  canViewRooms,
  canViewUsers,
  getRoleLabel,
  isReadOnlyAuditor,
} from "@/lib/rbac"

interface AdminLayoutProps {
  children: React.ReactNode
  title?: string
  subtitle?: string
  headerActions?: React.ReactNode
}

export function AdminLayout({
  children,
  title,
  subtitle,
  headerActions,
}: AdminLayoutProps) {
  const pathname = usePathname()
  const { user, properties, logout } = useAuth()
  const { locale, t } = useLocale()

  const role = user?.role
  const auditorMode = isReadOnlyAuditor(role)

  const navGroups: WorkspaceNavGroup[] = useMemo(() => {
    if (auditorMode) {
      return [
        {
          label: locale === "fr" ? "Audit & Conformité" : "Compliance Audit",
          items: [
            {
              id: "audit-overview",
              label: t("nav.audit"),
              href: "/admin/audit",
              icon: <ShieldCheck className="h-4 w-4" />,
            },
            {
              id: "audit-analytics",
              label: t("nav.analytics"),
              href: "/admin/analytics",
              icon: <BarChart3 className="h-4 w-4" />,
            },
            {
              id: "audit-users",
              label: locale === "fr" ? "Revue des Accès" : "Access & Roles",
              href: "/admin/users",
              icon: <Users className="h-4 w-4" />,
            },
            {
              id: "audit-reservations",
              label: locale === "fr" ? "Registre Réservations" : "Reservations Ledger",
              href: "/admin/reservations",
              icon: <CalendarDays className="h-4 w-4" />,
            },
            {
              id: "audit-loyalty",
              label: locale === "fr" ? "Réconciliation Fidélité" : "Loyalty Ledger",
              href: "/admin/loyalty",
              icon: <Gift className="h-4 w-4" />,
            },
          ],
        },
      ]
    }

    const commandItems: WorkspaceNavItem[] = [
      {
        id: "admin-dashboard",
        label: locale === "fr" ? "Poste de Commande" : "Command Deck",
        href: "/admin",
        icon: <Activity className="h-4 w-4" />,
      },
    ]

    if (canViewReservations(role)) {
      commandItems.push({
        id: "admin-reservations",
        label: t("nav.reservations"),
        href: "/admin/reservations",
        icon: <CalendarDays className="h-4 w-4" />,
      })
    }
    if (canViewRooms(role)) {
      commandItems.push({
        id: "admin-rooms",
        label: t("nav.rooms"),
        href: "/admin/rooms",
        icon: <BedDouble className="h-4 w-4" />,
      })
    }
    if (canViewEvents(role)) {
      commandItems.push({
        id: "admin-events",
        label: t("nav.events"),
        href: "/admin/events",
        icon: <Sparkles className="h-4 w-4" />,
      })
    }
    if (canViewAnalytics(role)) {
      commandItems.push({
        id: "admin-analytics",
        label: t("nav.analytics"),
        href: "/admin/analytics",
        icon: <BarChart3 className="h-4 w-4" />,
      })
    }

    const governanceItems: WorkspaceNavItem[] = []
    if (canViewUsers(role)) {
      governanceItems.push({
        id: "admin-users",
        label: t("nav.users"),
        href: "/admin/users",
        icon: <Users className="h-4 w-4" />,
      })
    }
    if (canViewEmployees(role)) {
      governanceItems.push({
        id: "admin-employees",
        label: t("nav.employees"),
        href: "/admin/employees",
        icon: <UserCheck className="h-4 w-4" />,
      })
    }
    if (canViewLoyalty(role)) {
      governanceItems.push({
        id: "admin-loyalty",
        label: t("nav.loyalty"),
        href: "/admin/loyalty",
        icon: <Gift className="h-4 w-4" />,
      })
    }
    if (canViewFeedback(role)) {
      governanceItems.push({
        id: "admin-feedback",
        label: t("nav.feedback"),
        href: "/admin/feedback",
        icon: <MessageSquare className="h-4 w-4" />,
      })
    }
    if (canManageSettings(role)) {
      governanceItems.push({
        id: "admin-settings",
        label: t("nav.settings"),
        href: "/admin/settings",
        icon: <Settings className="h-4 w-4" />,
      })
    }

    const groups: WorkspaceNavGroup[] = [
      {
        label: locale === "fr" ? "Opérations" : "Command",
        items: commandItems,
      },
    ]

    if (governanceItems.length > 0) {
      groups.push({
        label: locale === "fr" ? "Gouvernance" : "Governance",
        items: governanceItems,
      })
    }

    return groups
  }, [auditorMode, locale, role, t])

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
      title={title ?? ""}
      subtitle={subtitle}
      navGroups={navGroups}
      activeHref={pathname}
      userName={displayName}
      userEmail={user?.email}
      userRole={role}
      showPropertySwitcher
      liveStatusLabel={liveStatusLabel}
      showAuditorBanner={auditorMode}
      onLogout={() => void logout()}
      headerActions={headerActions}
    >
      {children}
    </WorkspaceShell>
  )
}
