"use client"

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import {
  BedDouble,
  BookmarkCheck,
  Building2,
  CalendarDays,
  Compass,
  Download,
  Gift,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  PartyPopper,
  Sun,
  User,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useAuth } from "@/components/auth-provider"
import { loyaltyApi, type LoyaltyAccount } from "@/lib/api"
import { useLocale } from "@/lib/i18n"
import {
  canAccessAdminConsole,
  canAccessEmployeeConsole,
  isClientRole,
} from "@/lib/rbac"
import { cn } from "@/lib/utils"

const emptySubscribe = () => () => {}

function GuestOverlookMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={cn("h-7 w-7 shrink-0", className)}
      aria-hidden="true"
    >
      <path d="M5 27V10.5L11.5 5.5V27H5Z" fill="url(#guestCopperA)" fillOpacity="0.92" />
      <path d="M13 27V4L19 7.5V27H13Z" fill="url(#guestCopperB)" />
      <path d="M20.5 27V11.5L27 8V27H20.5Z" fill="url(#guestCopperA)" fillOpacity="0.72" />
      <defs>
        <linearGradient id="guestCopperA" x1="5" y1="5" x2="27" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F0A45D" />
          <stop offset="1" stopColor="#C9732B" />
        </linearGradient>
        <linearGradient id="guestCopperB" x1="13" y1="4" x2="19" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F6B97A" />
          <stop offset="1" stopColor="#B8621E" />
        </linearGradient>
      </defs>
    </svg>
  )
}

export interface GuestPortalShellProps {
  children: ReactNode
  className?: string
  /** Optional override for hero pages wanting full-bleed inner sections */
  fullBleed?: boolean
}

export function GuestPortalShell({
  children,
  className,
  fullBleed = false,
}: GuestPortalShellProps) {
  const pathname = usePathname()
  const { user, properties, isAuthenticated, isLoading, logout } = useAuth()
  const { resolvedTheme, setTheme } = useTheme()
  const { locale, setLocale, t } = useLocale()
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false)
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccount | null>(null)
  const [installPrompt, setInstallPrompt] = useState<{
    prompt: () => Promise<void>
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
  } | null>(null)

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(
        event as unknown as {
          prompt: () => Promise<void>
          userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
        },
      )
    }
    const onAppInstalled = () => setInstallPrompt(null)
    window.addEventListener("beforeinstallprompt", onBeforeInstall)
    window.addEventListener("appinstalled", onAppInstalled)
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall)
      window.removeEventListener("appinstalled", onAppInstalled)
    }
  }, [])

  const handleInstallClick = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    await installPrompt.userChoice.catch(() => undefined)
    setInstallPrompt(null)
  }

  const isAdmin = canAccessAdminConsole(user?.role)
  const isEmployee = canAccessEmployeeConsole(user?.role)
  const isClient = isClientRole(user?.role)
  const flagshipProperty = properties[0]
  const propertyBadgeCode = flagshipProperty?.code ?? "OVLK-01"
  const propertyBadgeName = flagshipProperty?.name ?? "Overlook Flagship"

  useEffect(() => {
    let active = true
    if (!isAuthenticated || isLoading || !isClient) {
      return
    }
    loyaltyApi
      .getAccount()
      .then((account) => {
        if (active) setLoyaltyAccount(account)
      })
      .catch(() => {
        if (active) setLoyaltyAccount(null)
      })
    return () => {
      active = false
    }
  }, [isAuthenticated, isLoading, isClient, pathname])

  const desktopNav = [
    { href: "/rooms", label: t("guest.suites"), match: (p: string) => p === "/rooms" || p.startsWith("/rooms/") },
    { href: "/events", label: t("guest.experiences"), match: (p: string) => p === "/events" },
    ...(isAuthenticated
      ? [
          { href: "/my-reservations", label: t("guest.myStays"), match: (p: string) => p === "/my-reservations" || p === "/my-events" || p === "/my-feedback" },
          { href: "/my-loyalty", label: t("guest.loyalty"), match: (p: string) => p === "/my-loyalty" || p === "/loyalty-history" },
          { href: "/profile", label: t("guest.profile"), match: (p: string) => p === "/profile" },
        ]
      : []),
  ]

  const mobileTabs = [
    { href: "/", label: t("guest.explore"), icon: Compass, match: (p: string) => p === "/" },
    { href: "/rooms", label: t("guest.suites"), icon: BedDouble, match: (p: string) => p === "/rooms" || p.startsWith("/rooms/") },
    { href: "/events", label: t("guest.events"), icon: CalendarDays, match: (p: string) => p === "/events" },
    { href: "/my-reservations", label: t("guest.myStays"), icon: BookmarkCheck, match: (p: string) => p === "/my-reservations" || p === "/my-events" || p === "/my-feedback" },
    {
      href: isAuthenticated ? "/profile" : "/login",
      label: t("guest.account"),
      icon: User,
      match: (p: string) => p === "/profile" || p === "/my-loyalty" || p === "/login" || p === "/register",
    },
  ]

  const currentPath = pathname ?? "/"
  const initials =
    user?.firstName || user?.lastName
      ? `${user?.firstName?.[0] ?? ""}${user?.lastName?.[0] ?? ""}`.toUpperCase()
      : "OV"

  const isDark = mounted ? resolvedTheme === "dark" : false

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Variant L1 Sticky Sculpted Editorial Header */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-card/90 backdrop-blur-xl shadow-[0_6px_24px_-18px_rgba(15,23,42,0.28)]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Left: Brand Monogram + Property Pill */}
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
              <GuestOverlookMark className="transition-transform duration-200 group-hover:scale-105" />
              <div className="leading-none">
                <span className="block font-mono text-[9px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  MyBooking
                </span>
                <span className="block font-display text-base font-bold tracking-tight text-foreground">
                  OVERLOOK
                </span>
              </div>
            </Link>

            <span
              className="hidden xl:inline-flex items-center gap-1.5 text-xs text-muted-foreground max-w-[240px] truncate"
              title={`${propertyBadgeCode} ${propertyBadgeName}`}
            >
              <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="font-mono text-[11px]">{propertyBadgeCode}</span>
              <span className="truncate">{propertyBadgeName}</span>
            </span>
          </div>

          {/* Center: Desktop Editorial Navigation */}
          <nav
            aria-label="Guest navigation"
            className="hidden md:flex items-center gap-1 lg:gap-2"
          >
            {desktopNav.map((item) => {
              const active = item.match(currentPath)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative px-3 py-2 text-sm font-medium transition-colors rounded-lg",
                    active
                      ? "text-[var(--accent-copper)]"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                  )}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-3 -bottom-[13px] h-[2px] bg-[#C9732B]" />
                  )}
                </Link>
              )
            })}
            {isAdmin && (
              <Link
                href="/admin"
                className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>{t("guest.adminConsole")}</span>
              </Link>
            )}
            {!isAdmin && isEmployee && (
              <Link
                href="/employee/dashboard"
                className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>{t("guest.staffPortal")}</span>
              </Link>
            )}
          </nav>

          {/* Right: Install Pill, Live Points Pill, EN|FR, Theme Toggle, Auth / Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            {installPrompt && (
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-copper)]/35 bg-[var(--accent-copper)]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-copper)] transition-colors hover:bg-[var(--accent-copper)]/15"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>Install App</span>
              </button>
            )}
            {isAuthenticated && isClient && loyaltyAccount && (
              <Link
                href="/my-loyalty"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-copper)]/30 bg-[var(--accent-copper)]/10 px-2.5 sm:px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--accent-copper)] transition-colors hover:bg-[var(--accent-copper)]/15"
              >
                <Gift className="h-3.5 w-3.5 shrink-0" />
                <span>{loyaltyAccount.balance.toLocaleString()} pts</span>
              </Link>
            )}

            <div
              className="hidden sm:inline-flex items-center rounded-full border border-border bg-muted/50 p-0.5 text-[11px] font-semibold"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => setLocale("en")}
                className={cn(
                  "rounded-full px-2 py-0.5 transition-colors",
                  locale === "en"
                    ? "bg-card text-[var(--accent-copper)] shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale("fr")}
                className={cn(
                  "rounded-full px-2 py-0.5 transition-colors",
                  locale === "fr"
                    ? "bg-card text-[var(--accent-copper)] shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                FR
              </button>
            </div>

            <button
              type="button"
              onClick={() => setLocale(locale === "en" ? "fr" : "en")}
              aria-label="Switch language"
              className="sm:hidden inline-flex h-9 px-2.5 items-center justify-center rounded-full border border-border bg-muted/50 font-mono text-[11px] font-semibold uppercase text-[var(--accent-copper)] transition-colors hover:bg-muted"
            >
              {locale === "en" ? "FR" : "EN"}
            </button>

            <button
              type="button"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              aria-label={t("shell.toggleTheme")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-muted/50 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {isAuthenticated && user ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-card p-0.5 pr-0.5 sm:pr-2.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Account menu"
                >
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-[var(--accent-copper)]/15 font-mono text-xs font-bold text-[var(--accent-copper)]">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden lg:block max-w-[110px] truncate text-xs font-medium text-foreground">
                    {user.firstName || user.email}
                  </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-60 rounded-2xl p-1.5" align="end">
                  <div className="px-2.5 py-2">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {user.firstName} {user.lastName}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                    {isClient && loyaltyAccount && (
                      <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--accent-copper)]/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--accent-copper)]">
                        <Gift className="h-3 w-3" />
                        {loyaltyAccount.balance.toLocaleString()} pts
                      </p>
                    )}
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/profile" className="flex items-center cursor-pointer">
                      <User className="mr-2 h-4 w-4" />
                      <span>{t("guest.profile")}</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/my-reservations" className="flex items-center cursor-pointer">
                      <CalendarDays className="mr-2 h-4 w-4" />
                      <span>{t("guest.myStays")}</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/my-events" className="flex items-center cursor-pointer">
                      <PartyPopper className="mr-2 h-4 w-4" />
                      <span>My Events</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/my-loyalty" className="flex items-center cursor-pointer">
                      <Gift className="mr-2 h-4 w-4" />
                      <span>{t("guest.loyalty")}</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/my-feedback" className="flex items-center cursor-pointer">
                      <MessageSquare className="mr-2 h-4 w-4" />
                      <span>My Feedback</span>
                    </Link>
                  </DropdownMenuItem>
                  {isAdmin && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/admin" className="flex items-center cursor-pointer">
                          <LayoutDashboard className="mr-2 h-4 w-4" />
                          <span>{t("guest.adminConsole")}</span>
                        </Link>
                      </DropdownMenuItem>
                    </>
                  )}
                  {!isAdmin && isEmployee && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/employee/dashboard" className="flex items-center cursor-pointer">
                          <LayoutDashboard className="mr-2 h-4 w-4" />
                          <span>{t("guest.staffPortal")}</span>
                        </Link>
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => void logout()}
                    className="cursor-pointer text-destructive focus:text-destructive"
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>{t("nav.logout")}</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" asChild className="rounded-xl">
                  <Link href="/login">{t("guest.signIn")}</Link>
                </Button>
                <Button
                  size="sm"
                  asChild
                  className="hidden sm:inline-flex rounded-xl ds-3d-copper-btn border-0"
                >
                  <Link href="/register">{t("guest.register")}</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className={cn(
          "flex-1 pb-24 md:pb-12",
          !fullBleed && "mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8",
          className,
        )}
      >
        {children}
      </main>

      {/* Quiet Editorial Footer (Desktop & Tablet) */}
      <footer className="hidden md:block border-t border-border/70 bg-card/50 py-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 lg:px-8 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <GuestOverlookMark className="h-5 w-5" />
            <span className="font-display font-semibold text-foreground">MyBooking Overlook</span>
            <span className="font-mono text-[11px]">{propertyBadgeCode}</span>
            <span>{propertyBadgeName}</span>
          </div>
          <div className="flex items-center gap-5">
            <Link href="/rooms" className="hover:text-foreground transition-colors">
              {t("guest.suites")}
            </Link>
            <Link href="/events" className="hover:text-foreground transition-colors">
              {t("guest.experiences")}
            </Link>
            <span className="font-mono text-[11px]">© 2026 Overlook Hospitality</span>
          </div>
        </div>
      </footer>

      {/* Mobile Floating 5-Tab Bottom Navigation (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border/80 bg-card/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgba(15,23,42,0.28)]"
      >
        <div className="grid grid-cols-5 h-16">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon
            const active = tab.match(currentPath)
            return (
              <Link
                key={tab.href + tab.label}
                href={tab.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 text-[10px] font-semibold tracking-tight transition-colors",
                  active
                    ? "text-[var(--accent-copper)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className={cn("h-5 w-5", active && "stroke-[2.25]")} />
                <span className="truncate max-w-[68px]">{tab.label}</span>
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
