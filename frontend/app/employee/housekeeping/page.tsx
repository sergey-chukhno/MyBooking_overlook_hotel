"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  AlertCircle,
  BedDouble,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Play,
  Sparkles,
  Wrench,
  X,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  BentoKpiCard,
  EnterpriseDataTable,
  FloorRoomGrid,
  StatusBadge,
  type EnterpriseColumnDef,
  type FloorRoomTile,
  type RoomKeycapStatus,
} from "@/components/ds"
import { ShiftCalendar } from "@/components/employee/shift-calendar"
import { StaffWorkspaceShell } from "@/components/employee/staff-workspace-shell"
import { ProtectedRoute } from "@/components/protected-route"
import {
  dashboardBffApi,
  employeeApi,
  resolveOperationalStatus,
  roomOperationalApi,
  type Announcement,
  type EmployeeLeaveRequest,
  type EmployeeShift,
  type EmployeeTask,
  type OperationalRoomStatus,
  type Room,
} from "@/lib/api"
import { useLocale } from "@/lib/i18n"
import { normalizeRoleForDisplay } from "@/lib/rbac"

interface RoomBoardRow {
  publicId: string
  number: string
  floor: string
  location: string
  roomType: string
  capacity: number
  status: Room["status"]
  operationalStatus: OperationalRoomStatus
  allowedNextStatuses: OperationalRoomStatus[]
  description: string
}

function deriveFloor(roomNumber: string): string {
  const digits = roomNumber.replace(/\D/g, "")
  return digits.length >= 3 ? `F${digits[0]}` : "F1"
}

function formatLocation(r: Room): string {
  const floorCode =
    r.floor !== null && r.floor !== undefined
      ? `F${r.floor}`
      : deriveFloor(String(r.number ?? "101"))
  return [r.building, r.wing, floorCode].filter(Boolean).join(" · ")
}

function extractApiError(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const rec = err as {
      detail?: string
      message?: string
      response?: { detail?: string; message?: string; data?: { message?: string } }
    }
    return (
      rec.response?.detail ||
      rec.response?.message ||
      rec.response?.data?.message ||
      rec.detail ||
      rec.message ||
      fallback
    )
  }
  return fallback
}

function formatShiftWindow(shift: EmployeeShift, locale: string): { date: string; hours: string } {
  const start = new Date(shift.startAt)
  const end = new Date(shift.endAt)
  const tag = locale === "fr" ? "fr-FR" : "en-US"
  return {
    date: start.toLocaleDateString(tag, { weekday: "short", month: "short", day: "numeric" }),
    hours: `${start.toLocaleTimeString(tag, { hour: "2-digit", minute: "2-digit" })} – ${end.toLocaleTimeString(tag, { hour: "2-digit", minute: "2-digit" })}`,
  }
}

export default function HousekeepingWorkspacePage() {
  const { user, activePropertyPublicId } = useAuth()
  const { locale } = useLocale()

  const canonicalRole = normalizeRoleForDisplay(user?.role)
  const isMaintenance = canonicalRole === "MAINTENANCE"

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedBuilding, setSelectedBuilding] = useState<string>("all")
  const [rooms, setRooms] = useState<Room[]>([])
  const [tasks, setTasks] = useState<EmployeeTask[]>([])
  const [shifts, setShifts] = useState<EmployeeShift[]>([])
  const [leaveRequests, setLeaveRequests] = useState<EmployeeLeaveRequest[]>([])
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [updatingRoomId, setUpdatingRoomId] = useState<string | null>(null)
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null)

  // Mandatory-reason OOO / OOS Issue Modal
  const [showIssueModal, setShowIssueModal] = useState(false)
  const [issueRoomId, setIssueRoomId] = useState("")
  const [issueTargetStatus, setIssueTargetStatus] = useState<"OOO" | "OOS">("OOO")
  const [issueReason, setIssueReason] = useState("")
  const [issueNotes, setIssueNotes] = useState("")

  const fetchBoardData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = await dashboardBffApi.getStaffDashboard()
      const coreSections = [
        payload.sections.tasks,
        payload.sections.shifts,
        payload.sections.rooms,
      ]
      const attempted = coreSections.filter((s) => s.status !== "skipped").length
      const failures = coreSections.filter((s) => s.status === "error").length

      if (attempted > 0 && failures === attempted) {
        setError("Failed to load shift tasks, schedule, and room readiness from backend.")
        return
      }

      const loadedRooms = payload.data.rooms as unknown as Room[]
      setTasks(payload.data.tasks as unknown as EmployeeTask[])
      setShifts(payload.data.shifts as unknown as EmployeeShift[])
      setLeaveRequests(payload.data.leaveRequests as unknown as EmployeeLeaveRequest[])
      setRooms(loadedRooms)
      setAnnouncements(payload.data.announcements as unknown as Announcement[])
    } catch {
      setError("Failed to synchronize housekeeping shift workspace.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchBoardData()
  }, [fetchBoardData, activePropertyPublicId])

  const handleTaskStatus = useCallback(
    async (task: EmployeeTask, nextStatus: "IN_PROGRESS" | "DONE") => {
      setUpdatingTaskId(task.publicId)
      try {
        await employeeApi.updateTask(task.publicId, { status: nextStatus })
        toast.success(
          nextStatus === "DONE"
            ? `Task completed: ${task.title}`
            : `Task started: ${task.title}`,
        )
        await fetchBoardData()
      } catch {
        toast.error(`Unable to update task "${task.title}"`)
      } finally {
        setUpdatingTaskId(null)
      }
    },
    [fetchBoardData],
  )

  const handleOperationalTransition = useCallback(
    async (
      roomPublicId: string,
      roomNumber: string,
      target: OperationalRoomStatus,
      reason?: string,
      notes?: string,
    ): Promise<boolean> => {
      setUpdatingRoomId(roomPublicId)
      try {
        await roomOperationalApi.transitionStatus(roomPublicId, {
          newOperationalStatus: target,
          reason: reason?.trim() || undefined,
          notes: notes?.trim() || undefined,
        })
        toast.success(`Room #${roomNumber} → ${target}`, {
          description:
            target === "VC"
              ? "Marked Vacant Clean — Front Desk notified for inspection."
              : target === "OC"
                ? "Stayover service complete — suite is Occupied Clean."
                : target === "VD"
                  ? "Repair cleared — suite moved to Vacant Dirty for housekeeping."
                  : `Suite flagged ${target}.`,
        })
        await fetchBoardData()
        return true
      } catch (err) {
        toast.error(`Unable to update Room #${roomNumber}`, {
          description: extractApiError(
            err,
            "Your role or the room's current state may not permit this transition.",
          ),
        })
        return false
      } finally {
        setUpdatingRoomId(null)
      }
    },
    [fetchBoardData],
  )

  const eligibleIssueRooms = useCallback(
    (target: "OOO" | "OOS") =>
      rooms.filter((r) => {
        const op = resolveOperationalStatus(r)
        if (op === target) return false
        if (Array.isArray(r.allowedNextStatuses) && r.allowedNextStatuses.length > 0) {
          return r.allowedNextStatuses.includes(target)
        }
        return op !== "OOO" && op !== "OOS"
      }),
    [rooms],
  )

  const reportableRooms = useMemo(
    () => eligibleIssueRooms(issueTargetStatus),
    [eligibleIssueRooms, issueTargetStatus],
  )

  const openIssueModalForRoom = (room?: Room, preferredTarget: "OOO" | "OOS" = "OOO") => {
    setIssueTargetStatus(preferredTarget)
    setIssueReason("")
    setIssueNotes("")
    const eligible = eligibleIssueRooms(preferredTarget)
    if (room && eligible.some((r) => r.publicId === room.publicId)) {
      setIssueRoomId(room.publicId)
    } else {
      setIssueRoomId(eligible[0]?.publicId ?? "")
    }
    setShowIssueModal(true)
  }

  const handleToggleIssueTarget = (nextTarget: "OOO" | "OOS") => {
    setIssueTargetStatus(nextTarget)
    const eligible = eligibleIssueRooms(nextTarget)
    setIssueRoomId((prev) =>
      eligible.some((r) => r.publicId === prev) ? prev : eligible[0]?.publicId ?? "",
    )
  }

  const handleQuickIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetRoom = reportableRooms.find((r) => r.publicId === issueRoomId)
    if (!targetRoom) return
    const trimmedReason = issueReason.trim()
    if (!trimmedReason) {
      toast.error("Please enter a reason before flagging a room OOO/OOS.")
      return
    }
    const ok = await handleOperationalTransition(
      targetRoom.publicId,
      String(targetRoom.number),
      issueTargetStatus,
      trimmedReason,
      issueNotes,
    )
    if (ok) {
      setShowIssueModal(false)
      setIssueReason("")
      setIssueNotes("")
    }
  }

  // Focused turnover queue for HOUSEKEEPING: strictly VD & OD suites (keeps full catalog hidden)
  const turnoverRooms = useMemo(
    () =>
      rooms
        .filter((r) => {
          const op = resolveOperationalStatus(r)
          return op === "VD" || op === "OD"
        })
        .sort((a, b) => {
          const opA = resolveOperationalStatus(a)
          const opB = resolveOperationalStatus(b)
          if (opA !== opB) return opA === "VD" ? -1 : 1
          return String(a.number).localeCompare(String(b.number))
        }),
    [rooms],
  )

  const stats = useMemo(() => {
    const openTasks = tasks.filter((t) => t.status !== "DONE").length
    const completedTasks = tasks.filter((t) => t.status === "DONE").length
    const blockedCount = rooms.filter((r) => {
      const op = resolveOperationalStatus(r)
      return op === "OOO" || op === "OOS"
    }).length
    const upcomingShifts = [...shifts]
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
      .filter((s) => new Date(s.endAt).getTime() >= Date.now())
    const nextShiftLabel = upcomingShifts[0]
      ? formatShiftWindow(upcomingShifts[0], locale).hours
      : locale === "fr"
        ? "Repos"
        : "Off Duty"
    const nextShiftDate = upcomingShifts[0]
      ? formatShiftWindow(upcomingShifts[0], locale).date
      : locale === "fr"
        ? "Aucun quart planifié"
        : "No upcoming shift"
    return {
      openTasks,
      completedTasks,
      blockedCount,
      turnoverCount: turnoverRooms.length,
      nextShiftLabel,
      nextShiftDate,
    }
  }, [locale, rooms, shifts, tasks, turnoverRooms.length])

  const buildingOptions = useMemo(() => {
    const set = new Set<string>()
    for (const r of rooms) {
      if (r.building) set.add(r.building)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [rooms])

  const effectiveBuilding =
    selectedBuilding !== "all" && buildingOptions.includes(selectedBuilding)
      ? selectedBuilding
      : "all"

  const scopedRooms = useMemo(
    () =>
      effectiveBuilding === "all"
        ? rooms
        : rooms.filter((r) => r.building === effectiveBuilding),
    [effectiveBuilding, rooms],
  )

  const floorTiles: FloorRoomTile[] = useMemo(
    () =>
      scopedRooms.map((r) => ({
        roomPublicId: r.publicId,
        roomNumber: String(r.number ?? r.publicId.slice(0, 4)),
        floor:
          r.floor !== null && r.floor !== undefined
            ? `F${r.floor}`
            : deriveFloor(String(r.number ?? "101")),
        status: resolveOperationalStatus(r) as RoomKeycapStatus,
        suiteType: r.building ? `${r.building} · ${r.roomType}` : r.roomType,
      })),
    [scopedRooms],
  )

  const tableRows: RoomBoardRow[] = useMemo(() => {
    const mapped = scopedRooms.map((r) => {
      const floorCode =
        r.floor !== null && r.floor !== undefined
          ? `F${r.floor}`
          : deriveFloor(String(r.number ?? "101"))
      return {
        publicId: r.publicId,
        number: String(r.number ?? "—"),
        floor: floorCode,
        location: formatLocation(r),
        roomType: r.roomType ?? "STANDARD",
        capacity: r.capacity ?? 2,
        status: r.status ?? "AVAILABLE",
        operationalStatus: resolveOperationalStatus(r),
        allowedNextStatuses: (r.allowedNextStatuses ?? []) as OperationalRoomStatus[],
        description: r.description ?? "",
      }
    })

    return [...mapped].sort((a, b) => {
      const rank = (s: OperationalRoomStatus) => (s === "OOO" ? 0 : s === "OOS" ? 1 : 2)
      return rank(a.operationalStatus) - rank(b.operationalStatus)
    })
  }, [scopedRooms])

  const columns: EnterpriseColumnDef<RoomBoardRow>[] = useMemo(
    () => [
      {
        accessorKey: "number",
        header: locale === "fr" ? "Chambre" : "Room",
        cell: ({ row }) => (
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold tabular-nums">#{row.original.number}</span>
              <span className="font-mono text-[10px] text-muted-foreground">{row.original.floor}</span>
            </div>
            {row.original.location && (
              <span className="text-[10px] text-muted-foreground truncate max-w-[160px]">
                {row.original.location}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "roomType",
        header: locale === "fr" ? "Catégorie" : "Suite Type",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-foreground">{row.original.roomType}</p>
            {row.original.description && (
              <p className="max-w-[260px] truncate text-[11px] text-muted-foreground">
                {row.original.description}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "capacity",
        header: locale === "fr" ? "Capacité" : "Capacity",
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">{row.original.capacity} guests</span>
        ),
      },
      {
        accessorKey: "operationalStatus",
        header: locale === "fr" ? "Statut (7 états)" : "Operational Status",
        cell: ({ row }) => <StatusBadge status={row.original.operationalStatus} showCode />,
      },
      {
        id: "actions",
        header: locale === "fr" ? "Action Rapide" : "Quick Action",
        enableSorting: false,
        cell: ({ row }) => {
          const op = row.original.operationalStatus
          const isBusy = updatingRoomId === row.original.publicId
          const isBlocked = op === "OOO" || op === "OOS"
          const roomObj = rooms.find((r) => r.publicId === row.original.publicId)
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              {isBlocked ? (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void handleOperationalTransition(
                        row.original.publicId,
                        row.original.number,
                        "VD",
                        "Maintenance repair completed",
                      )
                    }
                    className="rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-300"
                  >
                    {isBusy
                      ? "..."
                      : locale === "fr"
                        ? "Réparé → VD"
                        : "Repair Complete → VD"}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      openIssueModalForRoom(roomObj, op === "OOO" ? "OOS" : "OOO")
                    }
                    className="rounded-lg border border-border bg-muted/40 px-2 py-1 font-mono text-[11px] font-medium text-foreground hover:border-[#E08E45]/50 disabled:opacity-50"
                  >
                    {op === "OOO" ? "→ OOS" : "→ OOO"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => openIssueModalForRoom(roomObj, "OOO")}
                  className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-500/20 disabled:opacity-40 dark:text-rose-300"
                >
                  {isBusy ? "..." : locale === "fr" ? "Bloquer OOO/OOS" : "Flag OOO / OOS"}
                </button>
              )}
            </div>
          )
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleOperationalTransition, locale, rooms, updatingRoomId],
  )

  return (
    <ProtectedRoute requiredRole="EMPLOYEE">
      <StaffWorkspaceShell
        title={
          isMaintenance
            ? locale === "fr"
              ? "Maintenance — Tâches & Suites OOO/OOS"
              : "Engineering Shift Workspace"
            : locale === "fr"
              ? "Mon Poste Gouvernance"
              : "Housekeeping Shift Workspace"
        }
        subtitle={
          isMaintenance
            ? locale === "fr"
              ? "Vos interventions assignées, horaires de quart et suites bloquées"
              : "Your assigned work orders, shift schedule, and OOO/OOS recovery board"
            : locale === "fr"
              ? "Suites à préparer (VD/OD), tâches du jour, calendrier et consignes"
              : "Turnover queue (VD/OD), assigned shift tasks, schedule, and team briefings"
        }
        headerActions={
          rooms.length > 0 ? (
            <button
              type="button"
              onClick={() => openIssueModalForRoom(undefined, "OOO")}
              className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {locale === "fr" ? "Signaler Chambre" : "Report Room Issue"}
              </span>
            </button>
          ) : undefined
        }
      >
        <div className="space-y-6">
          {/* Row 1: 4 Shift KPIs */}
          <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {!isMaintenance ? (
              <BentoKpiCard
                label={locale === "fr" ? "SUITES À NETTOYER" : "ROOMS TO SERVICE"}
                value={stats.turnoverCount}
                subtitle="VD / OD turnover queue"
                accent={stats.turnoverCount > 0 ? "amber" : "emerald"}
                loading={loading}
                icon={<Sparkles className="h-4 w-4" />}
              />
            ) : (
              <BentoKpiCard
                label={locale === "fr" ? "MES TÂCHES OUVERTES" : "MY OPEN TASKS"}
                value={stats.openTasks}
                accent="copper"
                loading={loading}
                icon={<ClipboardList className="h-4 w-4" />}
              />
            )}
            <BentoKpiCard
              label={locale === "fr" ? "TÂCHES TERMINÉES" : "COMPLETED TASKS"}
              value={stats.completedTasks}
              accent="emerald"
              loading={loading}
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
            <BentoKpiCard
              label={locale === "fr" ? "PROCHAIN QUART" : "NEXT SHIFT"}
              value={stats.nextShiftLabel}
              subtitle={stats.nextShiftDate}
              accent="default"
              loading={loading}
              icon={<CalendarClock className="h-4 w-4" />}
            />
            <BentoKpiCard
              label={locale === "fr" ? "BLOQUÉES (OOO/OOS)" : "OOO / OOS BLOCKED"}
              value={stats.blockedCount}
              accent={stats.blockedCount > 0 ? "rose" : "emerald"}
              loading={loading}
              icon={<Wrench className="h-4 w-4" />}
            />
          </div>

          {error ? (
            <div
              role="alert"
              className="ds-3d-card flex flex-col items-center justify-center gap-3 rounded-[20px] p-10 text-center"
            >
              <AlertCircle className="h-6 w-6 text-rose-500" />
              <p className="text-sm font-semibold text-foreground">{error}</p>
              <button
                type="button"
                onClick={() => void fetchBoardData()}
                className="ds-3d-copper-btn rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {locale === "fr" ? "Réessayer" : "Retry"}
              </button>
            </div>
          ) : (
            <>
              {/* Focused Turnover Queue for HOUSEKEEPING (VD / OD only — full catalog stays hidden) */}
              {!isMaintenance && (
                <section className="ds-3d-card ds-fade-up rounded-[20px] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr"
                          ? "SUITES À PRÉPARER (VD / OD)"
                          : "ROOMS NEEDING SERVICE (VD / OD)"}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "VD passe en VC (à inspecter par la réception) ; OD passe en OC (recouche faite)."
                          : "Checkout rooms (VD) advance to VC for inspection; stayovers (OD) return to OC."}
                      </p>
                    </div>
                    <Sparkles className="h-4 w-4 text-[#E08E45]" />
                  </div>

                  {loading ? (
                    <div className="h-24 animate-pulse rounded-xl bg-muted/60" />
                  ) : turnoverRooms.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 py-8 text-center">
                      <CheckCircle2 className="mb-2 h-6 w-6 text-emerald-500" />
                      <p className="text-sm font-medium text-foreground">
                        {locale === "fr"
                          ? "Aucune chambre sale (VD/OD) en attente"
                          : "All turnover and stayover rooms are caught up"}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Les départs (VD) et recouches Night Audit (OD) apparaîtront ici automatiquement."
                          : "Checkouts (VD) and Night Audit stayovers (OD) appear here automatically."}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {turnoverRooms.map((room) => {
                        const op = resolveOperationalStatus(room)
                        const isBusy = updatingRoomId === room.publicId
                        const target: OperationalRoomStatus = op === "VD" ? "VC" : "OC"
                        const loc = formatLocation(room)
                        return (
                          <div
                            key={room.publicId}
                            className="flex flex-col justify-between gap-3 rounded-xl border border-border/75 bg-muted/25 p-4"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-mono text-sm font-bold text-foreground">
                                  Room #{room.number}
                                  <span className="ml-1.5 font-sans text-xs font-normal text-muted-foreground">
                                    · {room.roomType}
                                  </span>
                                </p>
                                {loc && (
                                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                                    {loc}
                                  </p>
                                )}
                              </div>
                              <StatusBadge status={op} showCode />
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleOperationalTransition(
                                    room.publicId,
                                    String(room.number),
                                    target,
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {isBusy
                                  ? "..."
                                  : op === "VD"
                                    ? locale === "fr"
                                      ? "Propre (VC)"
                                      : "Mark Clean (VC)"
                                    : locale === "fr"
                                      ? "Recouche faite (OC)"
                                      : "Mark Serviced (OC)"}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openIssueModalForRoom(room, "OOO")}
                                title="Report issue (OOO/OOS)"
                                className="inline-flex items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/10 p-1.5 text-rose-700 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                              >
                                <Wrench className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Row 2: Tasks (7 cols) + Department Briefings (5 cols) */}
              <div className="ds-fade-up grid grid-cols-1 gap-5 xl:grid-cols-12">
                <div className="ds-3d-card rounded-[20px] p-5 xl:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr" ? "MES TÂCHES ASSIGNÉES" : "MY ASSIGNED TASKS"}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Mettez à jour l'avancement en direct pour votre responsable"
                          : "Start and complete tasks directly during your shift"}
                      </p>
                    </div>
                    <ClipboardList className="h-4 w-4 text-[#E08E45]" />
                  </div>

                  {loading ? (
                    <div className="h-40 animate-pulse rounded-xl bg-muted/60" />
                  ) : tasks.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 py-10 text-center">
                      <CheckCircle2 className="mb-2 h-6 w-6 text-emerald-500" />
                      <p className="text-sm font-medium text-foreground">
                        {locale === "fr"
                          ? "Aucune tâche assignée pour le moment"
                          : "No tasks assigned right now"}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Votre responsable publiera ici vos priorités."
                          : "Your Property Manager will assign additional priorities here."}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {tasks.map((task) => {
                        const isBusy = updatingTaskId === task.publicId
                        return (
                          <div
                            key={task.publicId}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/25 p-3.5"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-medium text-foreground">{task.title}</p>
                                <StatusBadge status={task.status} />
                              </div>
                              {task.description && (
                                <p className="text-xs text-muted-foreground">{task.description}</p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {task.status === "TODO" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleTaskStatus(task, "IN_PROGRESS")}
                                  className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-500/25 disabled:opacity-50 dark:text-sky-300"
                                >
                                  <Play className="h-3 w-3" />
                                  {isBusy ? "..." : locale === "fr" ? "Démarrer" : "Start"}
                                </button>
                              )}
                              {task.status !== "DONE" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleTaskStatus(task, "DONE")}
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  {isBusy ? "..." : locale === "fr" ? "Terminer" : "Complete"}
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="ds-3d-card flex flex-col justify-between rounded-[20px] p-5 xl:col-span-5 space-y-3">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr" ? "CONSIGNES D'ÉQUIPE" : "DEPARTMENT BRIEFINGS"}
                      </h2>
                      <Bell className="h-4 w-4 text-[#E08E45]" />
                    </div>

                    {announcements.length === 0 ? (
                      <p className="py-5 text-center text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Aucune annonce active pour votre équipe."
                          : "No active briefings for your department."}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {announcements.slice(0, 3).map((a) => (
                          <div
                            key={a.publicId}
                            className="rounded-xl border border-border/70 bg-muted/35 p-3 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-xs font-semibold text-foreground">
                                {a.title}
                              </p>
                              <span className="shrink-0 font-mono text-[9px] uppercase text-[#E08E45]">
                                {a.priority}
                              </span>
                            </div>
                            <p className="line-clamp-2 text-[11px] text-muted-foreground">
                              {a.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <Link
                    href="/employee/announcements"
                    className="inline-flex w-full items-center justify-center rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-medium text-foreground hover:border-[#E08E45]/40 transition-colors"
                  >
                    {locale === "fr" ? "Voir toutes les annonces" : "View All Announcements"}
                  </Link>
                </div>
              </div>

              {/* Row 3: Interactive Shift & Leave Calendar */}
              <div className="ds-fade-up">
                <ShiftCalendar shifts={shifts} leaveRequests={leaveRequests} locale={locale} />
              </div>

              {/* Row 4: Full-hotel 7-State Floor Matrix & OOO/OOS triage reserved for Maintenance */}
              {isMaintenance && (
                <div className="ds-fade-up space-y-4">
                  {buildingOptions.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["all", ...buildingOptions] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setSelectedBuilding(b)}
                          className={`rounded-full border px-3 py-1 font-mono text-[11px] font-medium transition-colors ${
                            effectiveBuilding === b
                              ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                              : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {b === "all" ? (locale === "fr" ? "Tous bâtiments" : "All Buildings") : b}
                        </button>
                      ))}
                    </div>
                  )}
                  {floorTiles.length > 0 ? (
                    <FloorRoomGrid
                      title={
                        locale === "fr"
                          ? "MATRICE 7 ÉTATS & MAINTENANCE"
                          : "7-STATE FLOOR & MAINTENANCE MATRIX"
                      }
                      rooms={floorTiles}
                      onSelectRoom={(tile) =>
                        toast.info(`Room #${tile.roomNumber} (${tile.floor})`, {
                          description: `${tile.suiteType ?? "Suite"} · Status: ${tile.status}`,
                        })
                      }
                    />
                  ) : (
                    <div className="ds-3d-card flex flex-col items-center justify-center gap-2 rounded-[20px] p-8 text-center">
                      <BedDouble className="h-6 w-6 text-muted-foreground" />
                      <p className="text-sm font-medium text-foreground">
                        {locale === "fr"
                          ? "Aucune chambre assignée à cet établissement"
                          : "No suites found for this property"}
                      </p>
                    </div>
                  )}

                  <EnterpriseDataTable
                    columns={columns}
                    data={tableRows}
                    loading={loading}
                    pageSize={6}
                    searchPlaceholder={
                      locale === "fr"
                        ? "Rechercher par chambre, étage ou statut..."
                        : "Search by room #, floor, or status..."
                    }
                    emptyTitle={
                      locale === "fr" ? "Aucune suite trouvée" : "No suites match your filter"
                    }
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Mandatory-Reason Room Issue Modal (OOO / OOS) */}
        {showIssueModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Flag Room Out of Order or Out of Service"
          >
            <form
              onSubmit={handleQuickIssueSubmit}
              className="ds-3d-card w-full max-w-md rounded-[22px] p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    {locale === "fr"
                      ? "Signaler un Problème Chambre"
                      : "Report Room Issue (OOO / OOS)"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {locale === "fr"
                      ? "Un motif obligatoire est enregistré dans l'historique d'audit."
                      : "A mandatory reason is recorded in the auditable room status log."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  aria-label="Close modal"
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {locale === "fr" ? "Type de blocage" : "Hold Type"}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleIssueTarget("OOO")}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      issueTargetStatus === "OOO"
                        ? "border-rose-500/60 bg-rose-500/18 text-rose-700 dark:text-rose-300"
                        : "border-border bg-muted/30 text-muted-foreground"
                    }`}
                  >
                    OOO · Out of Order
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleIssueTarget("OOS")}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      issueTargetStatus === "OOS"
                        ? "border-amber-500/60 bg-amber-500/18 text-amber-800 dark:text-amber-300"
                        : "border-border bg-muted/30 text-muted-foreground"
                    }`}
                  >
                    OOS · Out of Service
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {locale === "fr" ? "Chambre" : "Suite"}
                </label>
                {reportableRooms.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground">
                    No eligible suites can be transitioned to {issueTargetStatus}.
                  </p>
                ) : (
                  <select
                    value={issueRoomId}
                    onChange={(e) => setIssueRoomId(e.target.value)}
                    className="ds-3d-recessed h-9 w-full rounded-xl px-3 text-xs font-medium text-foreground"
                  >
                    {reportableRooms.map((r) => (
                      <option key={r.publicId} value={r.publicId}>
                        Room #{r.number} ({r.roomType}) — {resolveOperationalStatus(r)}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hk-issue-reason"
                  className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  {locale === "fr" ? "Motif obligatoire *" : "Mandatory Reason *"}
                </label>
                <input
                  id="hk-issue-reason"
                  type="text"
                  required
                  maxLength={160}
                  value={issueReason}
                  onChange={(e) => setIssueReason(e.target.value)}
                  placeholder="e.g., HVAC leak, broken latch, deep carpet clean..."
                  className="ds-3d-recessed h-9 w-full rounded-xl px-3 text-xs text-foreground placeholder:text-muted-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hk-issue-notes"
                  className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  {locale === "fr" ? "Notes (optionnel)" : "Notes (optional)"}
                </label>
                <textarea
                  id="hk-issue-notes"
                  rows={2}
                  maxLength={500}
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                  placeholder="Additional details for Engineering / Front Desk..."
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
                >
                  {locale === "fr" ? "Annuler" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={
                    Boolean(updatingRoomId) ||
                    reportableRooms.length === 0 ||
                    !issueRoomId ||
                    !issueReason.trim()
                  }
                  className="ds-3d-copper-btn rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                >
                  {updatingRoomId
                    ? "Updating..."
                    : locale === "fr"
                      ? `Passer en ${issueTargetStatus}`
                      : `Flag ${issueTargetStatus}`}
                </button>
              </div>
            </form>
          </div>
        )}
      </StaffWorkspaceShell>
    </ProtectedRoute>
  )
}
