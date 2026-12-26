"use client"

import { cn } from "@/lib/utils"

export type StatusTone = "emerald" | "amber" | "rose" | "sky" | "slate" | "gold" | "violet"

export interface StatusBadgeMeta {
  code: string
  label: string
  tone: StatusTone
}

const STATUS_REGISTRY: Record<string, { label: string; tone: StatusTone }> = {
  // 7-state hospitality room status machine
  VD: { label: "Vacant Dirty", tone: "amber" },
  VC: { label: "Vacant Clean", tone: "emerald" },
  INS: { label: "Inspected", tone: "sky" },
  OC: { label: "Occupied Clean", tone: "slate" },
  OD: { label: "Occupied Dirty", tone: "amber" },
  OOO: { label: "Out of Order", tone: "rose" },
  OOS: { label: "Out of Service", tone: "rose" },

  // Backend room availability statuses
  AVAILABLE: { label: "Available", tone: "emerald" },
  OCCUPIED: { label: "Occupied", tone: "sky" },
  OUT_OF_SERVICE: { label: "Out of Service", tone: "rose" },
  MAINTENANCE: { label: "Maintenance", tone: "amber" },

  // Reservation & booking lifecycle
  CONFIRMED: { label: "Confirmed", tone: "emerald" },
  PENDING: { label: "Pending", tone: "amber" },
  CANCELLED: { label: "Cancelled", tone: "rose" },
  CHECKED_IN: { label: "Checked In", tone: "sky" },
  CHECKED_OUT: { label: "Checked Out", tone: "slate" },

  // Operational task / shift / leave statuses
  TODO: { label: "To Do", tone: "slate" },
  IN_PROGRESS: { label: "In Progress", tone: "sky" },
  COMPLETED: { label: "Completed", tone: "emerald" },
  APPROVED: { label: "Approved", tone: "emerald" },
  REJECTED: { label: "Rejected", tone: "rose" },
  OPEN: { label: "Open", tone: "amber" },
  CLOSED: { label: "Closed", tone: "slate" },

  // Priority levels
  P1: { label: "P1 Critical", tone: "rose" },
  P2: { label: "P2 High", tone: "amber" },
  P3: { label: "P3 Standard", tone: "slate" },

  // Compliance, audit & loyalty ledger
  VERIFIED: { label: "Verified", tone: "emerald" },
  READ_ONLY: { label: "Read-Only", tone: "gold" },
  EARN: { label: "Earned", tone: "emerald" },
  EARNED: { label: "Earned", tone: "emerald" },
  REDEEM: { label: "Redeemed", tone: "violet" },
  REDEEMED: { label: "Redeemed", tone: "violet" },
  REFUND: { label: "Refunded", tone: "sky" },
  REFUNDED: { label: "Refunded", tone: "sky" },
  CLAWBACK: { label: "Clawback", tone: "rose" },
}

const TONE_CLASSES: Record<StatusTone, { pill: string; dot: string }> = {
  emerald: {
    pill: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
    dot: "bg-emerald-500 dark:bg-emerald-400",
  },
  amber: {
    pill: "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
    dot: "bg-amber-500 dark:bg-amber-400",
  },
  rose: {
    pill: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-300",
    dot: "bg-rose-500 dark:bg-rose-400",
  },
  sky: {
    pill: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:border-sky-400/25 dark:bg-sky-400/10 dark:text-sky-300",
    dot: "bg-sky-500 dark:bg-sky-400",
  },
  gold: {
    pill: "border-[#B8924A]/35 bg-[#B8924A]/10 text-[#8A692C] dark:border-[#D4A853]/35 dark:bg-[#D4A853]/10 dark:text-[#E5C278]",
    dot: "bg-[#B8924A] dark:bg-[#D4A853]",
  },
  violet: {
    pill: "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300",
    dot: "bg-violet-500 dark:bg-violet-400",
  },
  slate: {
    pill: "border-border bg-muted/60 text-muted-foreground",
    dot: "bg-muted-foreground/70",
  },
}

/**
 * Resolves any hospitality room, reservation, task, priority, or compliance code
 * to its canonical label and semantic tone.
 */
export function getStatusBadgeMeta(status: string | null | undefined): StatusBadgeMeta {
  const raw = (status ?? "").trim()
  const normalized = raw.toUpperCase().replace(/[\s-]+/g, "_")
  const match = STATUS_REGISTRY[normalized]

  if (match) {
    return {
      code: normalized,
      label: match.label,
      tone: match.tone,
    }
  }

  return {
    code: normalized || "UNKNOWN",
    label: raw ? raw.replace(/_/g, " ") : "Unknown",
    tone: "slate",
  }
}

export interface StatusBadgeProps {
  status: string | null | undefined
  /** Optional custom label overriding the canonical registry label */
  label?: string
  /** Show compact code prefix (e.g. "VD · Vacant Dirty") for operational boards */
  showCode?: boolean
  /** Override semantic tone if needed */
  tone?: StatusTone
  className?: string
}

export function StatusBadge({
  status,
  label,
  showCode = false,
  tone,
  className,
}: StatusBadgeProps) {
  const meta = getStatusBadgeMeta(status)
  const resolvedTone = tone ?? meta.tone
  const styles = TONE_CLASSES[resolvedTone]
  const displayLabel = label ?? meta.label

  return (
    <span
      data-status-code={meta.code}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5 whitespace-nowrap select-none",
        styles.pill,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", styles.dot)} aria-hidden="true" />
      {showCode && (
        <span className="font-mono text-[11px] font-semibold tracking-tight opacity-85">
          {meta.code}
        </span>
      )}
      {showCode && <span className="opacity-45" aria-hidden="true">·</span>}
      <span>{displayLabel}</span>
    </span>
  )
}
