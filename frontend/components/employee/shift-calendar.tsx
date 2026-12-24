"use client"

import { useMemo, useState } from "react"
import { CalendarClock, ChevronLeft, ChevronRight } from "lucide-react"
import { StatusBadge } from "@/components/ds"
import type { EmployeeLeaveRequest, EmployeeShift } from "@/lib/api"

interface ShiftCalendarProps {
  shifts: EmployeeShift[]
  leaveRequests: EmployeeLeaveRequest[]
  locale: string
}

function toDayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function parseIsoDayKey(iso: string): string {
  return iso.slice(0, 10)
}

function shiftHours(shift: EmployeeShift): number {
  const diffMs = new Date(shift.endAt).getTime() - new Date(shift.startAt).getTime()
  return Math.max(0, diffMs / 3_600_000)
}

function formatHourRange(shift: EmployeeShift, locale: string): string {
  const tag = locale === "fr" ? "fr-FR" : "en-US"
  const start = new Date(shift.startAt).toLocaleTimeString(tag, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
  const end = new Date(shift.endAt).toLocaleTimeString(tag, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
  return `${start}–${end}`
}

export function ShiftCalendar({ shifts, leaveRequests, locale }: ShiftCalendarProps) {
  const today = useMemo(() => new Date(), [])
  const todayKey = toDayKey(today)

  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())
  const [selectedKey, setSelectedKey] = useState(todayKey)

  const tag = locale === "fr" ? "fr-FR" : "en-US"
  const weekdays =
    locale === "fr"
      ? ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

  const shiftsByDay = useMemo(() => {
    const map = new Map<string, EmployeeShift[]>()
    for (const s of shifts) {
      const key = toDayKey(new Date(s.startAt))
      const list = map.get(key) ?? []
      list.push(s)
      map.set(key, list)
    }
    return map
  }, [shifts])

  const leavesByDay = useMemo(() => {
    const map = new Map<string, EmployeeLeaveRequest[]>()
    for (const lv of leaveRequests) {
      if (lv.status === "REJECTED") continue
      const fromKey = parseIsoDayKey(lv.fromDate)
      const toKey = parseIsoDayKey(lv.toDate)
      const cur = new Date(`${fromKey}T12:00:00`)
      const end = new Date(`${toKey}T12:00:00`)
      let guard = 0
      while (cur <= end && guard < 90) {
        const key = toDayKey(cur)
        const list = map.get(key) ?? []
        list.push(lv)
        map.set(key, list)
        cur.setDate(cur.getDate() + 1)
        guard += 1
      }
    }
    return map
  }, [leaveRequests])

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1)
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    // Monday-first index (0=Mon .. 6=Sun)
    const startOffset = (firstOfMonth.getDay() + 6) % 7
    const cells: Array<{ key: string; day: number; inMonth: boolean }> = []

    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate()
    for (let i = startOffset - 1; i >= 0; i -= 1) {
      const day = prevMonthDays - i
      const date = new Date(viewYear, viewMonth - 1, day)
      cells.push({ key: toDayKey(date), day, inMonth: false })
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(viewYear, viewMonth, day)
      cells.push({ key: toDayKey(date), day, inMonth: true })
    }

    while (cells.length % 7 !== 0) {
      const nextDay = cells.length - startOffset - daysInMonth + 1
      const date = new Date(viewYear, viewMonth + 1, nextDay)
      cells.push({ key: toDayKey(date), day: nextDay, inMonth: false })
    }

    return cells
  }, [viewMonth, viewYear])

  const monthlyScheduledHours = useMemo(() => {
    return shifts.reduce((acc, s) => {
      const d = new Date(s.startAt)
      if (d.getFullYear() === viewYear && d.getMonth() === viewMonth) {
        return acc + shiftHours(s)
      }
      return acc
    }, 0)
  }, [shifts, viewMonth, viewYear])

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(tag, {
    month: "long",
    year: "numeric",
  })

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11)
      setViewYear((y) => y - 1)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0)
      setViewYear((y) => y + 1)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const goToday = () => {
    setViewYear(today.getFullYear())
    setViewMonth(today.getMonth())
    setSelectedKey(todayKey)
  }

  const selectedShifts = shiftsByDay.get(selectedKey) ?? []
  const selectedLeaves = leavesByDay.get(selectedKey) ?? []
  const selectedDateLabel = new Date(`${selectedKey}T12:00:00`).toLocaleDateString(tag, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  })

  return (
    <div className="ds-3d-card rounded-[20px] p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E08E45]/35 bg-[#E08E45]/12 text-[#E08E45]">
            <CalendarClock className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
              {locale === "fr" ? "CALENDRIER DES QUARTS & CONGÉS" : "SHIFT & LEAVE CALENDAR"}
            </h2>
            <p className="text-[11px] text-muted-foreground capitalize">
              {monthLabel} ·{" "}
              <span className="font-mono text-foreground tabular-nums">
                {monthlyScheduledHours.toFixed(1)}h
              </span>{" "}
              {locale === "fr" ? "planifiées" : "scheduled"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Previous month"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goToday}
            className="h-8 rounded-lg border border-border bg-muted/40 px-2.5 font-mono text-[10px] font-semibold uppercase text-foreground hover:border-[#E08E45]/50 transition-colors"
          >
            {locale === "fr" ? "Auj." : "Today"}
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next month"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#E08E45]" />
          {locale === "fr" ? "Quart" : "Shift"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          {locale === "fr" ? "Congé Approuvé" : "Approved Leave"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          {locale === "fr" ? "Congé En Attente" : "Pending Leave"}
        </span>
      </div>

      {/* Weekday Row */}
      <div className="grid grid-cols-7 gap-1.5 text-center font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {weekdays.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>

      {/* Monthly Grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {calendarCells.map((cell) => {
          const dayShifts = shiftsByDay.get(cell.key) ?? []
          const dayLeaves = leavesByDay.get(cell.key) ?? []
          const isToday = cell.key === todayKey
          const isSelected = cell.key === selectedKey
          const hasApprovedLeave = dayLeaves.some((l) => l.status === "APPROVED")
          const hasPendingLeave = dayLeaves.some((l) => l.status === "PENDING")

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => setSelectedKey(cell.key)}
              className={`group flex min-h-[92px] flex-col items-start justify-between rounded-xl border p-2 text-left transition-all ${
                isSelected
                  ? "border-[#E08E45]/75 bg-[#E08E45]/15 ring-1 ring-[#E08E45]/40"
                  : isToday
                    ? "border-sky-500/50 bg-sky-500/8 hover:border-[#E08E45]/50"
                    : cell.inMonth
                      ? "border-border/60 bg-muted/20 hover:border-[#E08E45]/40"
                      : "border-transparent bg-transparent opacity-40 hover:opacity-75"
              }`}
            >
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  isToday ? "text-sky-400" : cell.inMonth ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                {cell.day}
              </span>

              <div className="mt-1.5 flex w-full flex-col gap-1">
                {dayShifts.map((shift) => (
                  <span
                    key={shift.publicId}
                    className="block rounded-md bg-[#E08E45]/22 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-tight text-[#A85917] whitespace-nowrap dark:text-[#F0A45D]"
                  >
                    {formatHourRange(shift, locale)}
                  </span>
                ))}
                {hasApprovedLeave && (
                  <span className="block rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-tight text-emerald-700 whitespace-normal dark:text-emerald-300">
                    {locale === "fr" ? "Congé Approuvé" : "Leave · Approved"}
                  </span>
                )}
                {!hasApprovedLeave && hasPendingLeave && (
                  <span className="block rounded-md bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-tight text-amber-800 whitespace-normal dark:text-amber-300">
                    {locale === "fr" ? "Congé En Attente" : "Leave · Pending"}
                  </span>
                )}
              </div>
            </button>
          )
        })}
      </div>

      {/* Selected Day Detail Strip */}
      <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 space-y-2">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground capitalize">
          {selectedDateLabel}
        </p>

        {selectedShifts.length === 0 && selectedLeaves.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {locale === "fr"
              ? "Aucun quart ni congé prévu ce jour."
              : "Off duty — no shift or leave scheduled for this date."}
          </p>
        ) : (
          <div className="space-y-2">
            {selectedShifts.map((s) => (
              <div
                key={s.publicId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E08E45]/35 bg-[#E08E45]/10 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-foreground">
                  {locale === "fr" ? "Quart Planifié" : "Scheduled Shift"}
                </span>
                <span className="font-mono text-foreground tabular-nums">
                  {formatHourRange(s, locale)} ({shiftHours(s).toFixed(1)}h)
                </span>
              </div>
            ))}
            {selectedLeaves.map((lv) => (
              <div
                key={lv.publicId ?? lv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-card/60 px-3 py-2 text-xs"
              >
                <span className="text-foreground">
                  {lv.reason || (locale === "fr" ? "Demande de congé" : "Leave Request")}
                </span>
                <StatusBadge status={lv.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
