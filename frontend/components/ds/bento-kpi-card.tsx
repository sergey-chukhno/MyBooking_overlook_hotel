"use client"

import { useId, type ReactNode } from "react"
import Link from "next/link"
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react"
import { cn } from "@/lib/utils"

export type KpiAccent = "default" | "gold" | "copper" | "emerald" | "amber" | "rose"
export type KpiDeltaDirection = "up" | "down" | "neutral"

export interface BentoKpiCardProps {
  label: string
  value: string | number
  subtitle?: string
  delta?: string
  deltaDirection?: KpiDeltaDirection
  icon?: ReactNode
  accent?: KpiAccent
  /** Optional numeric series rendered as a smooth inline copper/emerald sparkline */
  sparkline?: number[]
  loading?: boolean
  href?: string
  onClick?: () => void
  className?: string
}

const ACCENT_ICON_STYLES: Record<KpiAccent, string> = {
  default: "border-border bg-muted/60 text-foreground",
  gold: "border-[#E08E45]/30 bg-[#E08E45]/12 text-[#B8631E] dark:border-[#E08E45]/35 dark:bg-[#E08E45]/12 dark:text-[#F0A45D]",
  copper: "border-[#E08E45]/30 bg-[#E08E45]/12 text-[#B8631E] dark:border-[#E08E45]/35 dark:bg-[#E08E45]/12 dark:text-[#F0A45D]",
  emerald: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  amber: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  rose: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
}

const DELTA_STYLES: Record<KpiDeltaDirection, string> = {
  up: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
  down: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-300",
  neutral: "border-border bg-muted/70 text-muted-foreground",
}

function InlineSparkline({
  points,
  strokeColor,
}: {
  points: number[]
  strokeColor: string
}) {
  const gradId = useId()
  if (points.length < 2) return null

  const width = 92
  const height = 34
  const padX = 4
  const padY = 5
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1

  const coords = points.map((val, idx) => {
    const x = padX + (idx / (points.length - 1)) * (width - padX * 2)
    const y = height - padY - ((val - min) / span) * (height - padY * 2)
    return { x, y }
  })

  // Smooth cubic bezier path
  let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`
  for (let i = 0; i < coords.length - 1; i++) {
    const curr = coords[i]
    const next = coords[i + 1]
    const midX = ((curr.x + next.x) / 2).toFixed(1)
    linePath += ` C ${midX} ${curr.y.toFixed(1)}, ${midX} ${next.y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`
  }

  const last = coords[coords.length - 1]
  const first = coords[0]
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(1)} ${height} Z`

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.32" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="2.75" fill={strokeColor} />
    </svg>
  )
}

export function BentoKpiCard({
  label,
  value,
  subtitle,
  delta,
  deltaDirection = "neutral",
  icon,
  accent = "copper",
  sparkline,
  loading = false,
  href,
  onClick,
  className,
}: BentoKpiCardProps) {
  const isInteractive = Boolean(href || onClick)
  const sparkColor =
    accent === "emerald"
      ? "#34D399"
      : accent === "rose"
        ? "#FB7185"
        : "#E08E45"

  const content = (
    <div
      className={cn(
        "ds-3d-card relative flex flex-col justify-between rounded-[20px] p-5",
        isInteractive && "cursor-pointer hover:-translate-y-0.5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-muted-foreground">
          {label}
        </span>
        {icon && (
          <span
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border",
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
          <div className="h-8 w-28 animate-pulse rounded-lg bg-muted" />
          <div className="h-4 w-36 animate-pulse rounded-md bg-muted/70" />
        </div>
      ) : (
        <div className="mt-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="font-mono text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-[28px] sm:leading-8">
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

          {sparkline && sparkline.length >= 2 && (
            <InlineSparkline points={sparkline} strokeColor={sparkColor} />
          )}
        </div>
      )}
    </div>
  )

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[20px]">
        {content}
      </Link>
    )
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[20px]"
      >
        {content}
      </button>
    )
  }

  return content
}
