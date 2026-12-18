"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react"
import { cn } from "@/lib/utils"

export type KpiAccent = "default" | "gold" | "emerald" | "amber" | "rose"
export type KpiDeltaDirection = "up" | "down" | "neutral"

export interface BentoKpiCardProps {
  label: string
  value: string | number
  subtitle?: string
  delta?: string
  deltaDirection?: KpiDeltaDirection
  icon?: ReactNode
  accent?: KpiAccent
  loading?: boolean
  href?: string
  onClick?: () => void
  className?: string
}

const ACCENT_ICON_STYLES: Record<KpiAccent, string> = {
  default: "border-border bg-muted/60 text-foreground",
  gold: "border-[#B8924A]/30 bg-[#B8924A]/10 text-[#9A7432] dark:border-[#D4A853]/30 dark:bg-[#D4A853]/10 dark:text-[#E5C278]",
  emerald: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  amber: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  rose: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
}

const DELTA_STYLES: Record<KpiDeltaDirection, string> = {
  up: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  down: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  neutral: "border-border bg-muted/60 text-muted-foreground",
}

export function BentoKpiCard({
  label,
  value,
  subtitle,
  delta,
  deltaDirection = "neutral",
  icon,
  accent = "default",
  loading = false,
  href,
  onClick,
  className,
}: BentoKpiCardProps) {
  const isInteractive = Boolean(href || onClick)

  const content = (
    <div
      className={cn(
        "ds-luminous-card relative flex flex-col justify-between rounded-xl p-5",
        isInteractive && "cursor-pointer hover:-translate-y-0.5 transition-transform duration-150",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {label}
        </span>
        {icon && (
          <span
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
              ACCENT_ICON_STYLES[accent],
            )}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-busy="true" aria-label={`Loading ${label}`}>
          <div className="h-8 w-28 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-36 animate-pulse rounded-md bg-muted/70" />
        </div>
      ) : (
        <div className="mt-3">
          <div className="font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums sm:text-3xl">
            {value}
          </div>
          {(delta || subtitle) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
              {delta && (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums",
                    DELTA_STYLES[deltaDirection],
                  )}
                >
                  {deltaDirection === "up" && <ArrowUpRight className="h-3 w-3" aria-hidden="true" />}
                  {deltaDirection === "down" && <ArrowDownRight className="h-3 w-3" aria-hidden="true" />}
                  {deltaDirection === "neutral" && <Minus className="h-3 w-3" aria-hidden="true" />}
                  {delta}
                </span>
              )}
              {subtitle && <span className="text-muted-foreground">{subtitle}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  )

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl">
        {content}
      </Link>
    )
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
      >
        {content}
      </button>
    )
  }

  return content
}
