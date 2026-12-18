"use client"

import { useState, useSyncExternalStore, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import {
  Building2,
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
  showAuditorBanner?: boolean
  headerActions?: ReactNode
  children: ReactNode
}

const emptySubscribe = () => () => {}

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
            <p className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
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
              "group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary/10 text-foreground dark:bg-primary/15"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              collapsed && "justify-center px-2",
            )

            const inner = (
              <>
                <span
                  className={cn(
                    "shrink-0 transition-colors",
                    isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                  )}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
                {!collapsed && item.badge && (
                  <span className="ml-auto rounded-full border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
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
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex lg:flex-col lg:shrink-0 border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-out",
          sidebarCollapsed ? "w-[72px]" : "w-[256px]",
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            "flex h-16 items-center border-b border-sidebar-border px-4",
            sidebarCollapsed ? "justify-center" : "justify-between",
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#B8924A]/35 bg-[#B8924A]/12 text-[#9A7432] dark:border-[#D4A853]/35 dark:bg-[#D4A853]/12 dark:text-[#E5C278]">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight text-sidebar-foreground">
                  {t("brand.name")}
                </p>
                <p className="truncate font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  Hospitality OS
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
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-muted-foreground hover:border-border hover:bg-muted/70 hover:text-foreground transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {renderNavList(sidebarCollapsed)}

        {/* Sidebar Footer: Expand toggle + User card */}
        <div className="border-t border-sidebar-border p-3 space-y-2.5">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label={t("shell.expandSidebar")}
              title={t("shell.expandSidebar")}
              className="flex w-full items-center justify-center rounded-lg border border-border/80 bg-background/60 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          )}

          <div
            className={cn(
              "flex items-center gap-2.5 rounded-lg border border-border/70 bg-background/60 p-2",
              sidebarCollapsed && "justify-center",
            )}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-semibold text-primary">
              {userName.slice(0, 2).toUpperCase()}
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">{userName}</p>
                {userEmail && (
                  <p className="truncate text-[11px] text-muted-foreground">{userEmail}</p>
                )}
                <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
                  {roleLabel}
                </p>
              </div>
            )}
            {!sidebarCollapsed && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                aria-label={t("nav.logout")}
                title={t("nav.logout")}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border/80 bg-background/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile Vaul Drawer Trigger */}
            <Drawer open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
              <DrawerTrigger asChild>
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted lg:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
              </DrawerTrigger>
              <DrawerContent className="max-h-[85vh] bg-sidebar text-sidebar-foreground">
                <DrawerHeader className="border-b border-sidebar-border text-left">
                  <DrawerTitle className="flex items-center gap-2 text-base">
                    <Building2 className="h-4 w-4 text-[#B8924A] dark:text-[#D4A853]" />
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
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm font-medium text-rose-700 dark:text-rose-300"
                    >
                      <LogOut className="h-4 w-4" />
                      {t("nav.logout")}
                    </button>
                  </div>
                )}
              </DrawerContent>
            </Drawer>

            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-foreground sm:text-lg">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-xs text-muted-foreground sm:block">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* ⌘K Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label={t("shell.quickCommand")}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-xs text-muted-foreground hover:border-ring/50 hover:text-foreground transition-colors"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">{t("shell.quickCommand")}</span>
              <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-block">
                ⌘K
              </kbd>
            </button>

            {showPropertySwitcher && (
              <div className="hidden xl:block">
                <PropertySwitcher />
              </div>
            )}

            {/* EN / FR Locale Toggle */}
            <button
              type="button"
              onClick={toggleLocale}
              aria-label="Toggle language"
              title="Switch EN / FR"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-card px-2.5 font-mono text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              {locale.toUpperCase()}
            </button>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              aria-label={t("shell.toggleTheme")}
              title={t("shell.toggleTheme")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors"
            >
              {isClient && resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4 text-[#D4A853]" />
              ) : (
                <Moon className="h-4 w-4 text-muted-foreground" />
              )}
            </button>

            {headerActions}
          </div>
        </header>

        {/* Read-Only Compliance Auditor Banner */}
        {auditorMode && (
          <div
            role="status"
            data-testid="auditor-readonly-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B8924A]/30 bg-[#B8924A]/10 px-4 py-2.5 text-xs text-foreground sm:px-6 dark:border-[#D4A853]/30 dark:bg-[#D4A853]/10"
          >
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#9A7432] dark:text-[#E5C278]" />
              <span className="font-medium">{t("shell.auditorBanner")}</span>
            </div>
            <StatusBadge status="READ_ONLY" />
          </div>
        )}

        {/* Workspace Main Slot */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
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
