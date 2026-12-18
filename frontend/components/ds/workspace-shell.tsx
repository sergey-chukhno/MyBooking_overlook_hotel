"use client"

import { useState, useSyncExternalStore, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldAlert,
  Sun,
} from "lucide-react"
import { PropertySwitcher } from "@/components/property-switcher"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { CommandPalette } from "@/components/ds/command-palette"
import { StatusBadge } from "@/components/ds/status-badge"
import { useLocale } from "@/lib/i18n"
import { getRoleLabel, isReadOnlyAuditor, type UserRole } from "@/lib/rbac"
import { cn } from "@/lib/utils"

export interface WorkspaceNavItem {
  id: string
  label: string
  href: string
  icon: ReactNode
  badge?: string
  onClick?: () => void
}

export interface WorkspaceNavGroup {
  label: string
  items: WorkspaceNavItem[]
}

export interface WorkspaceShellProps {
  title: string
  subtitle?: string
  navGroups: WorkspaceNavGroup[]
  userName?: string
  userEmail?: string
  userRole?: UserRole | string | null
  onLogout?: () => void
  onNavigate?: (href: string) => void
  activeHref?: string
  showPropertySwitcher?: boolean
  /** Optional property pill label shown when unauthenticated/demo without live PropertySwitcher */
  propertyLabel?: string
  /** Optional glowing emerald telemetry pill (e.g. "LIVE · 5 PROPERTIES") */
  liveStatusLabel?: string
  showAuditorBanner?: boolean
  headerActions?: ReactNode
  children: ReactNode
}

const emptySubscribe = () => () => {}

function OverlookBrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={cn("h-7 w-7 shrink-0", className)}
      aria-hidden="true"
    >
      <path
        d="M5 27V10.5L11.5 5.5V27H5Z"
        fill="url(#overlookCopperA)"
        fillOpacity="0.92"
      />
      <path
        d="M13 27V4L19 7.5V27H13Z"
        fill="url(#overlookCopperB)"
      />
      <path
        d="M20.5 27V11.5L27 8V27H20.5Z"
        fill="url(#overlookCopperA)"
        fillOpacity="0.72"
      />
      <defs>
        <linearGradient id="overlookCopperA" x1="5" y1="5" x2="27" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F0A45D" />
          <stop offset="1" stopColor="#B8621E" />
        </linearGradient>
        <linearGradient id="overlookCopperB" x1="16" y1="4" x2="16" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F7C286" />
          <stop offset="1" stopColor="#C9732B" />
        </linearGradient>
      </defs>
    </svg>
  )
}

export function WorkspaceShell({
  title,
  subtitle,
  navGroups,
  userName = "Staff Member",
  userEmail,
  userRole,
  onLogout,
  onNavigate,
  activeHref,
  showPropertySwitcher = true,
  propertyLabel,
  liveStatusLabel,
  showAuditorBanner,
  headerActions,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname()
  const { resolvedTheme, setTheme } = useTheme()
  const { locale, toggleLocale, t } = useLocale()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)

  // React 19 hydration-safe client mount check without setState-in-effect
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )

  const currentPath = activeHref ?? pathname ?? ""
  const auditorMode = showAuditorBanner ?? isReadOnlyAuditor(userRole)
  const roleLabel = getRoleLabel(userRole)

  const renderNavList = (collapsed: boolean, onItemActivated?: () => void) => (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Workspace navigation">
      {navGroups.map((group) => (
        <div key={group.label} className="space-y-1">
          {!collapsed && (
            <p className="px-3 pb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              {group.label}
            </p>
          )}
          {group.items.map((item) => {
            const isActive =
              currentPath === item.href ||
              (item.href !== "/admin" &&
                item.href !== "/employee/dashboard" &&
                item.href !== "/style-demo" &&
                currentPath.startsWith(`${item.href}/`))

            const itemClasses = cn(
              "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150",
              isActive
                ? "ds-active-capsule"
                : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground",
              collapsed && "justify-center px-2",
            )

            const inner = (
              <>
                <span
                  className={cn(
                    "shrink-0 transition-colors",
                    isActive
                      ? "text-[#F0A45D]"
                      : "text-sidebar-foreground/60 group-hover:text-sidebar-foreground",
                  )}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
                {!collapsed && isActive && !item.badge && (
                  <span
                    className="ml-auto h-1.5 w-1.5 rounded-full bg-[#E08E45] shadow-[0_0_8px_#E08E45]"
                    aria-hidden="true"
                  />
                )}
                {!collapsed && item.badge && (
                  <span
                    className={cn(
                      "ml-auto rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums",
                      isActive
                        ? "bg-white/15 text-white"
                        : "border border-border bg-muted text-muted-foreground",
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </>
            )

            if (item.onClick) {
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => {
                    item.onClick?.()
                    onItemActivated?.()
                  }}
                  className={itemClasses}
                >
                  {inner}
                </button>
              )
            }

            return (
              <Link
                key={item.id}
                href={item.href}
                title={collapsed ? item.label : undefined}
                onClick={() => onItemActivated?.()}
                className={itemClasses}
              >
                {inner}
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-background text-foreground">
      {/* Desktop Detached Floating 24px Sidebar Island (Variant C2 Dark / C4 Light) */}
      <div className="hidden lg:block lg:shrink-0 p-3 pr-0">
        <aside
          className={cn(
            "ds-3d-island sticky top-3 flex h-[calc(100vh-1.5rem)] flex-col rounded-[24px] transition-[width] duration-200 ease-out",
            sidebarCollapsed ? "w-[76px]" : "w-[252px]",
          )}
        >
          {/* Brand Header */}
          <div
            className={cn(
              "flex h-[68px] items-center border-b border-sidebar-border px-4",
              sidebarCollapsed ? "justify-center" : "justify-between",
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <OverlookBrandMark />
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="font-display truncate text-sm font-bold tracking-tight text-sidebar-foreground">
                    MYBOOKING
                  </p>
                  <p className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    Overlook OS
                  </p>
                </div>
              )}
            </div>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label={t("shell.collapseSidebar")}
                title={t("shell.collapseSidebar")}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-muted-foreground hover:border-border hover:bg-muted/70 hover:text-foreground transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
          </div>

          {renderNavList(sidebarCollapsed)}

          {/* Sidebar Footer: Expand toggle + Operator Card */}
          <div className="border-t border-sidebar-border p-3 space-y-2.5">
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label={t("shell.expandSidebar")}
                title={t("shell.expandSidebar")}
                className="flex w-full items-center justify-center rounded-xl border border-border/80 bg-muted/50 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            )}

            <div
              className={cn(
                "flex items-center gap-2.5 rounded-2xl border border-sidebar-border bg-muted/40 p-2.5",
                sidebarCollapsed && "justify-center p-2",
              )}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E08E45]/35 bg-[#E08E45]/15 font-mono text-xs font-bold text-[#B8631E] dark:text-[#F0A45D]">
                {userName
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-sidebar-foreground">{userName}</p>
                  {userEmail && (
                    <p className="truncate text-[10px] text-muted-foreground">{userEmail}</p>
                  )}
                  <span className="mt-1 inline-flex rounded-md border border-[#E08E45]/35 bg-[#E08E45]/12 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-[#A85917] dark:text-[#F0A45D]">
                    {roleLabel}
                  </span>
                </div>
              )}
              {!sidebarCollapsed && onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label={t("nav.logout")}
                  title={t("nav.logout")}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Command Bar */}
        <header className="sticky top-0 z-30 flex min-h-[68px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-7">
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile Vaul Drawer Trigger */}
            <Drawer open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
              <DrawerTrigger asChild>
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  className="ds-3d-card inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-foreground lg:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
              </DrawerTrigger>
              <DrawerContent className="max-h-[85vh] bg-sidebar text-sidebar-foreground">
                <DrawerHeader className="border-b border-sidebar-border text-left">
                  <DrawerTitle className="font-display flex items-center gap-2.5 text-base font-bold">
                    <OverlookBrandMark className="h-6 w-6" />
                    {t("brand.name")}
                  </DrawerTitle>
                  <DrawerDescription className="font-mono text-xs">
                    {userName} · {roleLabel}
                  </DrawerDescription>
                </DrawerHeader>
                {showPropertySwitcher && (
                  <div className="border-b border-sidebar-border px-4 py-3">
                    <PropertySwitcher className="w-full" />
                  </div>
                )}
                {renderNavList(false, () => setMobileDrawerOpen(false))}
                {onLogout && (
                  <div className="border-t border-sidebar-border p-4">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileDrawerOpen(false)
                        onLogout()
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm font-medium text-rose-700 dark:text-rose-300"
                    >
                      <LogOut className="h-4 w-4" />
                      {t("nav.logout")}
                    </button>
                  </div>
                )}
              </DrawerContent>
            </Drawer>

            {showPropertySwitcher ? (
              <div className="hidden sm:block">
                <PropertySwitcher />
              </div>
            ) : propertyLabel ? (
              <div className="ds-3d-card hidden items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-foreground sm:inline-flex">
                <span className="h-2 w-2 rounded-full bg-[#E08E45]" aria-hidden="true" />
                <span className="font-mono tracking-tight">{propertyLabel}</span>
              </div>
            ) : null}

            {/* Recessed 3D ⌘K Command Bar */}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label={t("shell.quickCommand")}
              className="ds-3d-recessed inline-flex h-10 items-center gap-2.5 rounded-xl px-3 text-xs text-muted-foreground hover:text-foreground transition-colors sm:min-w-[200px] sm:justify-between"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t("shell.quickCommand")}...</span>
              </span>
              <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                ⌘K
              </kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Glowing Live Telemetry Pill */}
            {liveStatusLabel && (
              <div className="hidden items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 font-mono text-[11px] font-semibold tracking-wide text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300 xl:inline-flex">
                <span className="ds-live-dot h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                {liveStatusLabel}
              </div>
            )}

            {/* Segmented EN | FR Switcher */}
            <button
              type="button"
              onClick={toggleLocale}
              aria-label="Toggle language"
              title="Switch EN / FR"
              className="ds-3d-recessed inline-flex h-10 items-center gap-1 rounded-xl p-1 font-mono text-[11px] font-semibold"
            >
              <span
                className={cn(
                  "rounded-lg px-2 py-1 transition-colors",
                  locale === "en"
                    ? "bg-[#E08E45]/20 text-[#A85917] dark:text-[#F0A45D]"
                    : "text-muted-foreground",
                )}
              >
                EN
              </span>
              <span
                className={cn(
                  "rounded-lg px-2 py-1 transition-colors",
                  locale === "fr"
                    ? "bg-[#E08E45]/20 text-[#A85917] dark:text-[#F0A45D]"
                    : "text-muted-foreground",
                )}
              >
                FR
              </span>
            </button>

            {/* Light / Dark Toggle */}
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              aria-label={t("shell.toggleTheme")}
              title={t("shell.toggleTheme")}
              className="ds-3d-card inline-flex h-10 w-10 items-center justify-center rounded-xl text-foreground"
            >
              {isClient && resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4 text-[#F0A45D]" />
              ) : (
                <Moon className="h-4 w-4 text-foreground" />
              )}
            </button>

            {headerActions}
          </div>
        </header>

        {/* Read-Only Compliance Auditor Banner */}
        {auditorMode && (
          <div className="px-4 pb-2 sm:px-6 lg:px-7">
            <div
              role="status"
              data-testid="auditor-readonly-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E08E45]/35 bg-[#E08E45]/10 px-4 py-2.5 text-xs text-foreground"
            >
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#C9732B] dark:text-[#F0A45D]" />
                <span className="font-medium">{t("shell.auditorBanner")}</span>
              </div>
              <StatusBadge status="READ_ONLY" />
            </div>
          </div>
        )}

        {/* Workspace Main Slot */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-8 pt-2 sm:px-6 lg:px-7">
          {(title || subtitle) && (
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-[26px]">
                  {title}
                </h1>
                {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
              </div>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Global ⌘K Command Palette */}
      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        role={userRole}
        onLogout={onLogout}
        onNavigate={onNavigate}
      />
    </div>
  )
}
