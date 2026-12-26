"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { CalendarDays, MessageSquare, PartyPopper } from "lucide-react"
import { cn } from "@/lib/utils"

const HUB_TABS = [
  { href: "/my-reservations", label: "Room Stays", icon: CalendarDays },
  { href: "/my-events", label: "Event Bookings", icon: PartyPopper },
  { href: "/my-feedback", label: "My Reviews", icon: MessageSquare },
] as const

export function ClientHubTabs() {
  const pathname = usePathname()

  return (
    <div
      className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-border bg-muted/50 p-1"
      role="tablist"
      aria-label="Client stays navigation"
    >
      {HUB_TABS.map((tab) => {
        const Icon = tab.icon
        const active = pathname === tab.href
        return (
          <Link
            key={tab.href}
            href={tab.href}
            role="tab"
            aria-selected={active}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all",
              active
                ? "bg-card text-[var(--accent-copper)] shadow-sm border border-border/80"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{tab.label}</span>
          </Link>
        )
      })}
    </div>
  )
}
