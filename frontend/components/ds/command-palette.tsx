"use client"

import { useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import {
  BarChart3,
  BedDouble,
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  Gift,
  Languages,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCircle,
  Users,
} from "lucide-react"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import { useLocale } from "@/lib/i18n"
import {
  canAccessAdminConsole,
  canAccessEmployeeBookings,
  canAccessEmployeeConsole,
  canManageSettings,
  canViewAnalytics,
  canManageEmployees,
  canViewEmployees,
  canViewEvents,
  canViewFeedback,
  canViewLoyalty,
  canViewReservations,
  canViewRooms,
  canViewUsers,
  isClientRole,
  isReadOnlyAuditor,
  type UserRole,
} from "@/lib/rbac"

export interface CommandDestination {
  id: string
  href: string
  labelKey: string
  fallbackLabel: string
  group: "workspace" | "operations" | "guest"
  keywords: string[]
  iconName:
    | "dashboard"
    | "users"
    | "rooms"
    | "reservations"
    | "events"
    | "employees"
    | "feedback"
    | "loyalty"
    | "analytics"
    | "settings"
    | "audit"
    | "announcements"
    | "leave"
    | "profile"
}

/**
 * Pure RBAC-aware destination resolver for the global ⌘K Command Palette.
 * Strictly mirrors lib/rbac.ts predicates so staff/auditor/guest roles only see
 * routes they are authorized to visit.
 */
export function getCommandDestinationsForRole(
  role: UserRole | string | null | undefined,
): CommandDestination[] {
  const destinations: CommandDestination[] = []

  if (isReadOnlyAuditor(role)) {
    destinations.push(
      {
        id: "admin-audit",
        href: "/admin/audit",
        labelKey: "nav.audit",
        fallbackLabel: "Compliance Audit",
        group: "workspace",
        keywords: ["audit", "compliance", "reconciliation", "read-only", "financial"],
        iconName: "audit",
      },
      {
        id: "admin-analytics",
        href: "/admin/analytics",
        labelKey: "nav.analytics",
        fallbackLabel: "Analytics",
        group: "workspace",
        keywords: ["analytics", "revenue", "revpar", "adr", "reports"],
        iconName: "analytics",
      },
      {
        id: "admin-users",
        href: "/admin/users",
        labelKey: "nav.users",
        fallbackLabel: "Users",
        group: "workspace",
        keywords: ["users", "accounts", "roles", "rbac", "access"],
        iconName: "users",
      },
      {
        id: "admin-reservations",
        href: "/admin/reservations",
        labelKey: "nav.reservations",
        fallbackLabel: "Reservations",
        group: "workspace",
        keywords: ["reservations", "bookings", "ledger", "revenue"],
        iconName: "reservations",
      },
      {
        id: "admin-loyalty",
        href: "/admin/loyalty",
        labelKey: "nav.loyalty",
        fallbackLabel: "Loyalty",
        group: "workspace",
        keywords: ["loyalty", "points", "clawback", "ledger"],
        iconName: "loyalty",
      },
    )
    return destinations
  }

  if (canAccessAdminConsole(role)) {
    destinations.push({
      id: "admin-dashboard",
      href: "/admin",
      labelKey: "nav.dashboard",
      fallbackLabel: "Admin Dashboard",
      group: "workspace",
      keywords: ["admin", "home", "overview", "command", "kpi"],
      iconName: "dashboard",
    })
  }

  if (canViewUsers(role)) {
    destinations.push({
      id: "admin-users",
      href: "/admin/users",
      labelKey: "nav.users",
      fallbackLabel: "Users",
      group: "workspace",
      keywords: ["users", "accounts", "roles", "rbac", "permissions"],
      iconName: "users",
    })
  }

  if (canViewRooms(role)) {
    destinations.push({
      id: "admin-rooms",
      href: "/admin/rooms",
      labelKey: "nav.rooms",
      fallbackLabel: "Rooms",
      group: "workspace",
      keywords: ["rooms", "inventory", "suites", "rates"],
      iconName: "rooms",
    })
  }

  if (canViewReservations(role)) {
    destinations.push({
      id: "admin-reservations",
      href: "/admin/reservations",
      labelKey: "nav.reservations",
      fallbackLabel: "Reservations",
      group: "workspace",
      keywords: ["reservations", "bookings", "arrivals", "check-in"],
      iconName: "reservations",
    })
  }

  if (canViewEvents(role)) {
    destinations.push({
      id: "admin-events",
      href: "/admin/events",
      labelKey: "nav.events",
      fallbackLabel: "Events",
      group: "workspace",
      keywords: ["events", "spa", "conference", "installations"],
      iconName: "events",
    })
  }

  if (canViewEmployees(role)) {
    destinations.push({
      id: "admin-employees",
      href: "/admin/employees",
      labelKey: "nav.employees",
      fallbackLabel: "Employees",
      group: "workspace",
      keywords: ["employees", "staff", "shifts", "roster"],
      iconName: "employees",
    })
  }

  if (canManageEmployees(role)) {
    destinations.push(
      {
        id: "admin-leave",
        href: "/admin/leave",
        labelKey: "nav.leave",
        fallbackLabel: "Leave Approvals",
        group: "workspace",
        keywords: ["leave", "absence", "approvals", "vacation", "hr"],
        iconName: "leave",
      },
      {
        id: "admin-announcements",
        href: "/admin/announcements",
        labelKey: "nav.announcements",
        fallbackLabel: "Staff Announcements",
        group: "workspace",
        keywords: ["announcements", "briefings", "housekeeping", "broadcast"],
        iconName: "announcements",
      },
    )
  }

  if (canViewFeedback(role)) {
    destinations.push({
      id: "admin-feedback",
      href: "/admin/feedback",
      labelKey: "nav.feedback",
      fallbackLabel: "Feedback",
      group: "workspace",
      keywords: ["feedback", "reviews", "guests", "ratings"],
      iconName: "feedback",
    })
  }

  if (canViewLoyalty(role)) {
    destinations.push({
      id: "admin-loyalty",
      href: "/admin/loyalty",
      labelKey: "nav.loyalty",
      fallbackLabel: "Loyalty",
      group: "workspace",
      keywords: ["loyalty", "points", "rewards", "ledger"],
      iconName: "loyalty",
    })
  }

  if (canViewAnalytics(role)) {
    destinations.push({
      id: "admin-analytics",
      href: "/admin/analytics",
      labelKey: "nav.analytics",
      fallbackLabel: "Analytics",
      group: "workspace",
      keywords: ["analytics", "revenue", "revpar", "adr", "reports"],
      iconName: "analytics",
    })
  }

  if (canManageSettings(role)) {
    destinations.push({
      id: "admin-settings",
      href: "/admin/settings",
      labelKey: "nav.settings",
      fallbackLabel: "Settings",
      group: "workspace",
      keywords: ["settings", "configuration", "hotel", "property"],
      iconName: "settings",
    })
  }

  if (canAccessEmployeeConsole(role)) {
    const isFrontDesk = canAccessEmployeeBookings(role)
    destinations.push(
      {
        id: isFrontDesk ? "employee-front-desk" : "employee-housekeeping",
        href: isFrontDesk ? "/employee/front-desk" : "/employee/housekeeping",
        labelKey: isFrontDesk ? "nav.frontDesk" : "nav.housekeeping",
        fallbackLabel: isFrontDesk ? "Front Desk" : "Housekeeping",
        group: "operations",
        keywords: isFrontDesk
          ? ["front desk", "arrivals", "dispatch", "check-in", "dashboard"]
          : ["housekeeping", "maintenance", "turnover", "rooms", "floor", "dashboard"],
        iconName: "dashboard",
      },
      {
        id: "employee-rooms",
        href: "/employee/rooms",
        labelKey: "nav.rooms",
        fallbackLabel: "Room Status",
        group: "operations",
        keywords: ["housekeeping", "rooms", "clean", "dirty", "maintenance"],
        iconName: "rooms",
      },
      {
        id: "employee-announcements",
        href: "/employee/announcements",
        labelKey: "nav.announcements",
        fallbackLabel: "Announcements",
        group: "operations",
        keywords: ["announcements", "notices", "briefing", "team"],
        iconName: "announcements",
      },
      {
        id: "employee-leave",
        href: "/employee/leave",
        labelKey: "nav.leave",
        fallbackLabel: "Leave Requests",
        group: "operations",
        keywords: ["leave", "vacation", "pto", "time off"],
        iconName: "leave",
      },
    )
  }

  if (canAccessEmployeeBookings(role)) {
    destinations.push({
      id: "employee-bookings",
      href: "/employee/bookings",
      labelKey: "nav.reservations",
      fallbackLabel: "Front Desk Bookings",
      group: "operations",
      keywords: ["front desk", "bookings", "check-in", "check-out", "guests"],
      iconName: "reservations",
    })
  }

  if (isClientRole(role) || !role) {
    destinations.push(
      {
        id: "guest-rooms",
        href: "/rooms",
        labelKey: "nav.rooms",
        fallbackLabel: "Browse Rooms",
        group: "guest",
        keywords: ["rooms", "book", "suites", "stay"],
        iconName: "rooms",
      },
      {
        id: "guest-reservations",
        href: "/my-reservations",
        labelKey: "nav.reservations",
        fallbackLabel: "My Reservations",
        group: "guest",
        keywords: ["my reservations", "stays", "bookings"],
        iconName: "reservations",
      },
      {
        id: "guest-loyalty",
        href: "/my-loyalty",
        labelKey: "nav.loyalty",
        fallbackLabel: "My Loyalty",
        group: "guest",
        keywords: ["loyalty", "points", "rewards"],
        iconName: "loyalty",
      },
      {
        id: "guest-profile",
        href: "/profile",
        labelKey: "nav.profile",
        fallbackLabel: "Profile",
        group: "guest",
        keywords: ["profile", "account", "preferences"],
        iconName: "profile",
      },
    )
  }

  return destinations
}

function renderDestinationIcon(name: CommandDestination["iconName"]) {
  const cls = "h-4 w-4 text-muted-foreground"
  switch (name) {
    case "dashboard":
      return <LayoutDashboard className={cls} />
    case "users":
      return <Users className={cls} />
    case "rooms":
      return <BedDouble className={cls} />
    case "reservations":
      return <CalendarDays className={cls} />
    case "events":
      return <Sparkles className={cls} />
    case "employees":
      return <Building2 className={cls} />
    case "feedback":
      return <MessageSquare className={cls} />
    case "loyalty":
      return <Gift className={cls} />
    case "analytics":
      return <BarChart3 className={cls} />
    case "settings":
      return <Settings className={cls} />
    case "audit":
      return <ShieldCheck className={cls} />
    case "announcements":
      return <Bell className={cls} />
    case "leave":
      return <ClipboardList className={cls} />
    case "profile":
      return <UserCircle className={cls} />
  }
}

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  role?: UserRole | string | null
  onLogout?: () => void
  onNavigate?: (href: string) => void
}

export function CommandPalette({
  open,
  onOpenChange,
  role,
  onLogout,
  onNavigate,
}: CommandPaletteProps) {
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const { locale, toggleLocale, t } = useLocale()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, onOpenChange])

  const destinations = useMemo(() => getCommandDestinationsForRole(role), [role])

  const workspaceItems = destinations.filter((item) => item.group === "workspace")
  const operationsItems = destinations.filter((item) => item.group === "operations")
  const guestItems = destinations.filter((item) => item.group === "guest")

  const handleSelectHref = (href: string) => {
    onOpenChange(false)
    if (onNavigate) {
      onNavigate(href)
    } else {
      router.push(href)
    }
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("shell.quickCommand")}
      description={t("shell.searchPlaceholder")}
      className="max-w-lg border border-border/80 shadow-xl"
    >
      <CommandInput placeholder={t("shell.searchPlaceholder")} />
      <CommandList>
        <CommandEmpty>{t("shell.noResults")}</CommandEmpty>

        {workspaceItems.length > 0 && (
          <CommandGroup heading="Workspace">
            {workspaceItems.map((item) => (
              <CommandItem
                key={item.id}
                value={`${t(item.labelKey, item.fallbackLabel)} ${item.keywords.join(" ")}`}
                onSelect={() => handleSelectHref(item.href)}
              >
                {renderDestinationIcon(item.iconName)}
                <span>{t(item.labelKey, item.fallbackLabel)}</span>
                <CommandShortcut className="font-mono">{item.href}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {operationsItems.length > 0 && (
          <CommandGroup heading="Operations">
            {operationsItems.map((item) => (
              <CommandItem
                key={item.id}
                value={`${t(item.labelKey, item.fallbackLabel)} ${item.keywords.join(" ")}`}
                onSelect={() => handleSelectHref(item.href)}
              >
                {renderDestinationIcon(item.iconName)}
                <span>{t(item.labelKey, item.fallbackLabel)}</span>
                <CommandShortcut className="font-mono">{item.href}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {guestItems.length > 0 && (
          <CommandGroup heading="Guest Portal">
            {guestItems.map((item) => (
              <CommandItem
                key={item.id}
                value={`${t(item.labelKey, item.fallbackLabel)} ${item.keywords.join(" ")}`}
                onSelect={() => handleSelectHref(item.href)}
              >
                {renderDestinationIcon(item.iconName)}
                <span>{t(item.labelKey, item.fallbackLabel)}</span>
                <CommandShortcut className="font-mono">{item.href}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        <CommandSeparator />

        <CommandGroup heading="Preferences">
          <CommandItem
            value="toggle theme light dark mode appearance"
            onSelect={() => {
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
              onOpenChange(false)
            }}
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4 text-muted-foreground" />
            ) : (
              <Moon className="h-4 w-4 text-muted-foreground" />
            )}
            <span>{t("shell.toggleTheme")}</span>
            <CommandShortcut className="font-mono">
              {resolvedTheme === "dark" ? "Light" : "Dark"}
            </CommandShortcut>
          </CommandItem>

          <CommandItem
            value="switch language locale english french en fr"
            onSelect={() => {
              toggleLocale()
              onOpenChange(false)
            }}
          >
            <Languages className="h-4 w-4 text-muted-foreground" />
            <span>Language: {locale === "en" ? "Switch to Français" : "Switch to English"}</span>
            <CommandShortcut className="font-mono">{locale.toUpperCase()}</CommandShortcut>
          </CommandItem>

          {onLogout && (
            <CommandItem
              value="logout sign out exit session"
              onSelect={() => {
                onOpenChange(false)
                onLogout()
              }}
            >
              <LogOut className="h-4 w-4 text-rose-500" />
              <span>{t("nav.logout")}</span>
            </CommandItem>
          )}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
