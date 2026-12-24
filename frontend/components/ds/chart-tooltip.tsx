"use client"

import { cn } from "@/lib/utils"

/**
 * Subtle translucent copper hover band replacing Recharts' default solid grey cursor box.
 */
export const DS_BAR_CURSOR = {
  fill: "rgba(224, 142, 69, 0.07)",
  radius: 10,
}

/**
 * Harmonized 7-color DS-001 categorical palette balanced for both
 * Variant C2 (Liquid Smoked Glass Dark) and Variant C4 (Sculpted Porcelain Light).
 */
export const DS_CHART_PALETTE = [
  "#E08E45", // Burnished Copper
  "#34D399", // Emerald Jade
  "#60A5FA", // Alpine Blue
  "#A78BFA", // Amethyst Violet
  "#FBBF24", // Warm Gold
  "#FB7185", // Crimson Rose
  "#2DD4BF", // Glacier Teal
] as const

const SEMANTIC_CHART_COLORS: Record<string, string> = {
  CONFIRMED: "#34D399",
  EARN: "#34D399",
  EARNED: "#34D399",
  "POINTS EARNED": "#34D399",
  AVAILABLE: "#34D399",
  READY: "#34D399",
  "READY / AVAILABLE": "#34D399",
  "SUITES READY": "#34D399",
  "5★": "#34D399",
  REPLIED: "#34D399",
  CLIENT: "#34D399",
  "GUEST CLIENTS": "#34D399",
  "CONFIRMED REVENUE": "#34D399",
  "4★": "#2DD4BF",
  IN_HOUSE: "#2DD4BF",
  "IN-HOUSE": "#2DD4BF",
  ACTIVE: "#2DD4BF",
  OCCUPIED: "#E08E45",
  REDEEM: "#E08E45",
  REDEEMED: "#E08E45",
  "POINTS REDEEMED": "#E08E45",
  "2★": "#E08E45",
  ARRIVALS: "#E08E45",
  "ARRIVALS TODAY": "#E08E45",
  PENDING: "#FBBF24",
  "3★": "#FBBF24",
  DEPARTURES: "#FBBF24",
  "DEPARTURES TODAY": "#FBBF24",
  "PENDING REPLIES": "#FBBF24",
  CANCELLED: "#FB7185",
  VOIDED: "#FB7185",
  "CANCELLED / VOIDED": "#FB7185",
  CLAWBACK: "#FB7185",
  "POINTS CLAWBACK": "#FB7185",
  OUT_OF_SERVICE: "#FB7185",
  "OUT OF SERVICE": "#FB7185",
  OOO: "#FB7185",
  "1★": "#FB7185",
  PRIVILEGED: "#A78BFA",
  "PRIVILEGED ROLES": "#A78BFA",
  "SUPER ADMIN": "#A78BFA",
  AUDITOR: "#A78BFA",
  "OPERATIONAL STAFF": "#60A5FA",
  "FRONT DESK": "#60A5FA",
  HOUSEKEEPING: "#60A5FA",
}

/**
 * Resolves a semantic color for known hospitality statuses, ratings, loyalty flows,
 * or governance tiers; otherwise cycles cleanly through {@link DS_CHART_PALETTE}.
 */
export function getSemanticChartColor(label: string | null | undefined, index = 0): string {
  const key = (label ?? "").trim().toUpperCase()
  if (key && key in SEMANTIC_CHART_COLORS) {
    return SEMANTIC_CHART_COLORS[key]
  }
  return DS_CHART_PALETTE[Math.abs(index) % DS_CHART_PALETTE.length]
}

export interface DsChartTooltipProps {
  active?: boolean
  payload?: ReadonlyArray<{
    name?: string | number
    value?: number | string
    color?: string
    fill?: string
    dataKey?: string | number
    payload?: { fill?: string; color?: string }
  }>
  label?: string | number
  /** Custom formatter for numeric values */
  valueFormatter?: (value: number, name?: string) => string
  /** Hide tooltip completely when all hovered entries have value 0 */
  hideZero?: boolean
}

/**
 * High-contrast Dual-Mode (C2 Smoked Glass Dark / C4 Sculpted Titanium Light)
 * Recharts tooltip with tabular JetBrains Mono alignment.
 */
export function DsChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
  hideZero = false,
}: DsChartTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null
  }

  const numericValues = payload.map((entry) => Number(entry.value ?? 0))
  if (hideZero && numericValues.every((v) => v === 0)) {
    return null
  }

  const headerLabel = label !== undefined && label !== "" ? String(label) : String(payload[0]?.name ?? "")

  return (
    <div className="rounded-xl border border-[#E08E45]/45 bg-popover/95 px-3 py-2 text-popover-foreground shadow-xl backdrop-blur-md">
      {headerLabel && (
        <p className="mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {headerLabel}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = Number(entry.value ?? 0)
          const entryName = String(entry.name ?? entry.dataKey ?? "")
          const formatted = valueFormatter
            ? valueFormatter(val, entryName)
            : val.toLocaleString("en-US")
          const dotColor =
            entry.payload?.fill || entry.payload?.color || entry.color || entry.fill || "#E08E45"

          return (
            <div key={`${entryName}-${idx}`} className="flex items-center justify-between gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: dotColor }}
                />
                <span className="capitalize">{entryName}</span>
              </span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {formatted}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export interface DsDonutLegendItem {
  name: string
  value: number
  color: string
}

export function DsDonutLegend({
  items,
  className,
}: {
  items: DsDonutLegendItem[]
  className?: string
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0)

  return (
    <div className={cn("mt-3 flex flex-wrap items-center justify-center gap-2", className)}>
      {items.map((item) => {
        const pct = total > 0 ? Math.round((item.value / total) * 100) : 0
        return (
          <div
            key={item.name}
            className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/45 px-2.5 py-1 text-[11px]"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            <span className="font-medium text-foreground">{item.name}</span>
            <span className="font-mono text-muted-foreground tabular-nums">
              {item.value} ({pct}%)
            </span>
          </div>
        )
      })}
    </div>
  )
}
