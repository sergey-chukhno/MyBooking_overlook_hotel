"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  AlertCircle,
  BedDouble,
  Bell,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  History,
  LogIn,
  LogOut as LogOutIcon,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  BentoKpiCard,
  DsChartTooltip,
  EnterpriseDataTable,
  FloorRoomGrid,
  StatusBadge,
  getSemanticChartColor,
  type EnterpriseColumnDef,
  type FloorRoomTile,
  type RoomKeycapStatus,
} from "@/components/ds"
import { ShiftCalendar } from "@/components/employee/shift-calendar"
import { StaffWorkspaceShell } from "@/components/employee/staff-workspace-shell"
import { ProtectedRoute } from "@/components/protected-route"
import { RoomStatusHistoryModal } from "@/components/room/room-status-history-modal"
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
  type Reservation,
  type Room,
} from "@/lib/api"
import { useLocale } from "@/lib/i18n"

type FrontDeskTab = "dispatch" | "schedule"
type DispatchFilter = "ALL" | "ARRIVALS" | "DEPARTURES" | "IN_HOUSE"

interface DispatchRow {
  id: string
  roomPublicId: string
  roomNumber: string
  roomOpStatus: OperationalRoomStatus
  guestName: string
  checkIn: string
  checkOut: string
  status: string
  totalPrice: number
}

const SEVEN_STATES: OperationalRoomStatus[] = ["INS", "VC", "VD", "OC", "OD", "OOO", "OOS"]

function deriveFloor(roomNumber: string): string {
  const digits = roomNumber.replace(/\D/g, "")
  return digits.length >= 3 ? `F${digits[0]}` : "F1"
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

export default function FrontDeskWorkspacePage() {
  const { activePropertyPublicId } = useAuth()
  const { locale } = useLocale()

  const [activeTab, setActiveTab] = useState<FrontDeskTab>("dispatch")
  const [filter, setFilter] = useState<DispatchFilter>("ALL")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedBuilding, setSelectedBuilding] = useState<string>("all")
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [tasks, setTasks] = useState<EmployeeTask[]>([])
  const [shifts, setShifts] = useState<EmployeeShift[]>([])
  const [leaveRequests, setLeaveRequests] = useState<EmployeeLeaveRequest[]>([])
  const [updatingRoomId, setUpdatingRoomId] = useState<string | null>(null)
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null)

  // Quick-action drawer/modal + Status History modal
  const lastFetchedAtRef = useRef<number>(0)
  const inFlightRef = useRef<boolean>(false)
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null)
  const [oosReason, setOosReason] = useState("")
  const [historyRoom, setHistoryRoom] = useState<Room | null>(null)

  const fetchFrontDeskData = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent)
    if (silent && inFlightRef.current) return
    inFlightRef.current = true
    if (!silent) {
      setLoading(true)
      setError(null)
    }

    try {
      const payload = await dashboardBffApi.getStaffDashboard()
      const coreSections = [payload.sections.reservations, payload.sections.rooms]
      const attempted = coreSections.filter((s) => s.status !== "skipped").length
      const failures = coreSections.filter((s) => s.status === "error").length

      if (attempted > 0 && failures === attempted) {
        if (!silent) {
          setError("Failed to load front desk reservations and room availability from backend.")
        }
        return
      }

      setReservations(payload.data.reservations as unknown as Reservation[])
      setRooms(payload.data.rooms as unknown as Room[])
      setAnnouncements(payload.data.announcements as unknown as Announcement[])
      setTasks(payload.data.tasks as unknown as EmployeeTask[])
      setShifts(payload.data.shifts as unknown as EmployeeShift[])
      setLeaveRequests(payload.data.leaveRequests as unknown as EmployeeLeaveRequest[])
      lastFetchedAtRef.current = Date.now()
    } catch {
      if (!silent) {
        setError("Unable to load Front Desk dispatch data.")
      }
    } finally {
      inFlightRef.current = false
      if (!silent) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    void fetchFrontDeskData()
  }, [fetchFrontDeskData, activePropertyPublicId])

  // Throttled silent refresh when tab becomes visible after >= 5s
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return
      if (Date.now() - lastFetchedAtRef.current < 5_000) return
      void fetchFrontDeskData({ silent: true })
    }
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => document.removeEventListener("visibilitychange", onVisibilityChange)
  }, [fetchFrontDeskData])

  const handleRoomTransition = useCallback(
    async (
      roomPublicId: string,
      roomNumber: string,
      target: OperationalRoomStatus,
      actionLabel: string,
      reason?: string,
    ): Promise<boolean> => {
      if (!roomPublicId) {
        toast.error(`Cannot resolve room record for Room #${roomNumber}`)
        return false
      }
      setUpdatingRoomId(roomPublicId)
      try {
        await roomOperationalApi.transitionStatus(roomPublicId, {
          newOperationalStatus: target,
          reason: reason?.trim() || undefined,
        })
        toast.success(`${actionLabel} — Room #${roomNumber} → ${target}`, {
          description:
            target === "OC"
              ? "Guest checked in. Suite is now Occupied Clean (OC)."
              : target === "VD"
                ? "Guest checked out. Suite moved to Vacant Dirty (VD) for Housekeeping."
                : target === "INS"
                  ? "Suite inspected & released for check-in (INS)."
                  : target === "OD"
                    ? "Marked Occupied Dirty (OD) for stayover service."
                    : `Suite updated to ${target}.`,
        })
        await fetchFrontDeskData()
        return true
      } catch (err) {
        toast.error(`${actionLabel} failed for Room #${roomNumber}`, {
          description: extractApiError(err, "Unable to update operational room status."),
        })
        return false
      } finally {
        setUpdatingRoomId(null)
      }
    },
    [fetchFrontDeskData],
  )

  const handleTaskStatus = useCallback(
    async (task: EmployeeTask, nextStatus: "IN_PROGRESS" | "DONE") => {
      setUpdatingTaskId(task.publicId)
      try {
        await employeeApi.updateTask(task.publicId, { status: nextStatus })
        toast.success(
          nextStatus === "DONE" ? `Task completed: ${task.title}` : `Task started: ${task.title}`,
        )
        await fetchFrontDeskData()
      } catch {
        toast.error(`Unable to update task "${task.title}"`)
      } finally {
        setUpdatingTaskId(null)
      }
    },
    [fetchFrontDeskData],
  )

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), [])

  const roomByPublicId = useMemo(() => {
    const map = new Map<string, Room>()
    for (const r of rooms) map.set(r.publicId, r)
    return map
  }, [rooms])

  const selectedRoom = selectedRoomId ? (roomByPublicId.get(selectedRoomId) ?? null) : null

  const roomByNumber = useMemo(() => {
    const map = new Map<string, Room>()
    for (const r of rooms) map.set(String(r.number), r)
    return map
  }, [rooms])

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

  const stateCounts = useMemo(() => {
    const counts: Record<OperationalRoomStatus, number> = {
      INS: 0,
      VC: 0,
      VD: 0,
      OC: 0,
      OD: 0,
      OOO: 0,
      OOS: 0,
    }
    for (const r of rooms) {
      counts[resolveOperationalStatus(r)] += 1
    }
    return counts
  }, [rooms])

  const vcRooms = useMemo(
    () => rooms.filter((r) => resolveOperationalStatus(r) === "VC"),
    [rooms],
  )

  const stats = useMemo(() => {
    const confirmed = reservations.filter((r) => r.status === "CONFIRMED")
    const arrivalsToday = confirmed.filter((r) => (r.checkIn ?? "").slice(0, 10) === todayIso).length
    const departuresToday = confirmed.filter(
      (r) => (r.checkOut ?? "").slice(0, 10) === todayIso,
    ).length
    const inHouse = confirmed.filter((r) => {
      const ci = (r.checkIn ?? "").slice(0, 10)
      const co = (r.checkOut ?? "").slice(0, 10)
      return ci <= todayIso && co >= todayIso
    }).length
    return { arrivalsToday, departuresToday, inHouse, readySuites: stateCounts.INS }
  }, [reservations, stateCounts.INS, todayIso])

  const filteredRows: DispatchRow[] = useMemo(() => {
    const filtered = reservations.filter((r) => {
      const ci = (r.checkIn ?? "").slice(0, 10)
      const co = (r.checkOut ?? "").slice(0, 10)
      if (filter === "ARRIVALS") return r.status === "CONFIRMED" && ci === todayIso
      if (filter === "DEPARTURES") return r.status === "CONFIRMED" && co === todayIso
      if (filter === "IN_HOUSE") return r.status === "CONFIRMED" && ci <= todayIso && co >= todayIso
      return true
    })

    return filtered.map((r) => {
      const roomNumber = String(r.roomNumber ?? r.roomId ?? "—")
      const matchedRoom =
        (r.roomPublicId ? roomByPublicId.get(r.roomPublicId) : undefined) ??
        roomByNumber.get(roomNumber)
      return {
        id: String(r.publicId ?? r.id),
        roomPublicId: matchedRoom?.publicId ?? "",
        roomNumber,
        roomOpStatus: matchedRoom ? resolveOperationalStatus(matchedRoom) : "INS",
        guestName: r.clientName ?? r.clientEmail ?? `Client #${r.clientId ?? "—"}`,
        checkIn: (r.checkIn ?? "").slice(0, 10) || "—",
        checkOut: (r.checkOut ?? "").slice(0, 10) || "—",
        status: r.status ?? "PENDING",
        totalPrice: Number(r.totalPrice) || 0,
      }
    })
  }, [filter, reservations, roomByNumber, roomByPublicId, todayIso])

  const floorTiles: FloorRoomTile[] = useMemo(() => {
    const scoped =
      effectiveBuilding === "all"
        ? rooms
        : rooms.filter((r) => r.building === effectiveBuilding)
    return scoped.slice(0, 32).map((r) => ({
      roomPublicId: r.publicId,
      roomNumber: String(r.number ?? r.publicId.slice(0, 4)),
      floor:
        r.floor !== null && r.floor !== undefined
          ? `F${r.floor}`
          : deriveFloor(String(r.number ?? "101")),
      status: resolveOperationalStatus(r) as RoomKeycapStatus,
      suiteType: r.building ? `${r.building} · ${r.roomType}` : r.roomType,
    }))
  }, [effectiveBuilding, rooms])

  const columns: EnterpriseColumnDef<DispatchRow>[] = useMemo(
    () => [
      {
        accessorKey: "roomNumber",
        header: locale === "fr" ? "Chambre" : "Room",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-bold tabular-nums">
              #{row.original.roomNumber}
            </span>
            <StatusBadge status={row.original.roomOpStatus} showCode />
          </div>
        ),
      },
      { accessorKey: "guestName", header: locale === "fr" ? "Client" : "Guest" },
      {
        accessorKey: "checkIn",
        header: locale === "fr" ? "Arrivée" : "Check-In",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {row.original.checkIn}
          </span>
        ),
      },
      {
        accessorKey: "checkOut",
        header: locale === "fr" ? "Départ" : "Check-Out",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {row.original.checkOut}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: locale === "fr" ? "Statut" : "Booking",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: locale === "fr" ? "Accueil" : "Desk Action",
        enableSorting: false,
        cell: ({ row }) => {
          const isConfirmed = row.original.status === "CONFIRMED"
          const op = row.original.roomOpStatus
          const isBusy = updatingRoomId === row.original.roomPublicId

          if (!isConfirmed || !row.original.roomPublicId || op === "OOO" || op === "OOS") {
            return <span className="font-mono text-[11px] text-muted-foreground">—</span>
          }

          if (op === "INS") {
            return (
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleRoomTransition(
                    row.original.roomPublicId,
                    row.original.roomNumber,
                    "OC",
                    "Check-In",
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
              >
                <LogIn className="h-3 w-3" />
                {isBusy ? "..." : locale === "fr" ? "Arrivée (OC)" : "Check In (OC)"}
              </button>
            )
          }

          if (op === "VC") {
            return (
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleRoomTransition(
                    row.original.roomPublicId,
                    row.original.roomNumber,
                    "INS",
                    "Inspect",
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/45 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-500/25 disabled:opacity-50 dark:text-sky-300"
              >
                <ShieldCheck className="h-3 w-3" />
                {isBusy ? "..." : locale === "fr" ? "Inspecter (INS)" : "Inspect (INS)"}
              </button>
            )
          }

          if (op === "VD") {
            return (
              <span className="inline-flex items-center rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 font-mono text-[10px] font-medium text-amber-800 dark:text-amber-300">
                {locale === "fr" ? "Sale (VD) · Ménage" : "Dirty (VD) · Awaiting HK"}
              </span>
            )
          }

          // OC or OD -> Check Out to VD (+ optional OC -> OD stayover trigger)
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleRoomTransition(
                    row.original.roomPublicId,
                    row.original.roomNumber,
                    "VD",
                    "Check-Out",
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-300"
              >
                <LogOutIcon className="h-3 w-3" />
                {isBusy ? "..." : locale === "fr" ? "Départ → VD" : "Check Out → VD"}
              </button>
              {op === "OC" && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void handleRoomTransition(
                      row.original.roomPublicId,
                      row.original.roomNumber,
                      "OD",
                      "Stayover Dirty",
                    )
                  }
                  title="Mark Occupied Dirty (OD) for stayover service"
                  className="rounded-lg border border-border bg-muted/40 px-2 py-1 font-mono text-[10px] font-medium text-foreground hover:border-[#E08E45]/50 disabled:opacity-50"
                >
                  → OD
                </button>
              )}
            </div>
          )
        },
      },
    ],
    [handleRoomTransition, locale, updatingRoomId],
  )

  return (
    <ProtectedRoute requiredRole="EMPLOYEE">
      <StaffWorkspaceShell
        title={
          locale === "fr"
            ? "Réception — Arrivées & Dispatch"
            : "Front Desk — Arrivals & Dispatch"
        }
        subtitle={
          locale === "fr"
            ? "Arrivées du jour, inspections VC→INS, check-in/out et disponibilité 7 états"
            : "Today's arrivals, VC→INS inspections, check-in/out controls, and 7-state readiness"
        }
        headerActions={
          <button
            type="button"
            onClick={() => void fetchFrontDeskData()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card/80 px-3.5 text-xs font-semibold text-foreground hover:border-[#E08E45]/50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">{locale === "fr" ? "Actualiser" : "Refresh"}</span>
          </button>
        }
      >
        <div className="space-y-6">
          {/* Clean 2-Tab Front Desk Bar */}
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Front Desk sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "dispatch"}
              onClick={() => setActiveTab("dispatch")}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-xs font-semibold transition-all ${
                activeTab === "dispatch"
                  ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                  : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <CalendarCheck2 className="h-3.5 w-3.5" />
              {locale === "fr" ? "Arrivées & Dispatch" : "Arrivals & Dispatch"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "schedule"}
              onClick={() => setActiveTab("schedule")}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-xs font-semibold transition-all ${
                activeTab === "schedule"
                  ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                  : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              {locale === "fr" ? "Mon Planning & Tâches" : "My Schedule & Tasks"}
            </button>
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
                onClick={() => void fetchFrontDeskData()}
                className="ds-3d-copper-btn rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {locale === "fr" ? "Réessayer" : "Retry"}
              </button>
            </div>
          ) : activeTab === "dispatch" ? (
            <>
              {/* Awaiting Inspection (VC) Alert Banner */}
              {vcRooms.length > 0 && (
                <div
                  role="status"
                  className="ds-fade-up rounded-[20px] border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                        {vcRooms.length}{" "}
                        {vcRooms.length === 1
                          ? "suite cleaned & awaiting inspection (VC)"
                          : "suites cleaned & awaiting inspection (VC)"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {vcRooms.map((r) => {
                      const isBusy = updatingRoomId === r.publicId
                      return (
                        <div
                          key={r.publicId}
                          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-background/85 px-3 py-1.5 text-xs"
                        >
                          <span className="font-mono font-bold text-foreground">#{r.number}</span>
                          <span className="text-muted-foreground">{r.roomType}</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleRoomTransition(
                                r.publicId,
                                String(r.number),
                                "INS",
                                "Inspect & Release",
                              )
                            }
                            className="rounded-lg bg-sky-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-700 hover:bg-sky-500/30 disabled:opacity-50 dark:text-sky-300"
                          >
                            {isBusy ? "..." : "Inspect → INS"}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Row 1: 4 Front Desk KPIs */}
              <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <BentoKpiCard
                  label={locale === "fr" ? "ARRIVÉES AUJOURD'HUI" : "ARRIVALS TODAY"}
                  value={stats.arrivalsToday}
                  accent="copper"
                  loading={loading}
                  icon={<LogIn className="h-4 w-4" />}
                  onClick={() => setFilter("ARRIVALS")}
                />
                <BentoKpiCard
                  label={locale === "fr" ? "DÉPARTS AUJOURD'HUI" : "DEPARTURES TODAY"}
                  value={stats.departuresToday}
                  accent="amber"
                  loading={loading}
                  icon={<LogOutIcon className="h-4 w-4" />}
                  onClick={() => setFilter("DEPARTURES")}
                />
                <BentoKpiCard
                  label={locale === "fr" ? "CLIENTS EN SÉJOUR" : "IN-HOUSE STAYS"}
                  value={stats.inHouse}
                  accent="default"
                  loading={loading}
                  icon={<CalendarCheck2 className="h-4 w-4" />}
                  onClick={() => setFilter("IN_HOUSE")}
                />
                <BentoKpiCard
                  label={locale === "fr" ? "SUITES PRÊTES (INS)" : "SUITES READY (INS)"}
                  value={stats.readySuites}
                  subtitle={`${stateCounts.VC} VC · ${stateCounts.VD} VD · ${stateCounts.OOO + stateCounts.OOS} blocked`}
                  accent="emerald"
                  loading={loading}
                  icon={<BedDouble className="h-4 w-4" />}
                />
              </div>

              {/* 7-State Operational Readiness Strip */}
              <div className="ds-3d-card flex flex-wrap items-center gap-2 rounded-2xl px-4 py-3">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
                  7-State Readiness:
                </span>
                {SEVEN_STATES.map((code) => (
                  <div
                    key={code}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/35 px-2.5 py-0.5"
                  >
                    <StatusBadge status={code} label={String(stateCounts[code])} showCode className="border-0 bg-transparent px-0 py-0" />
                  </div>
                ))}
              </div>

              {!loading &&
                stats.arrivalsToday + stats.departuresToday + stats.inHouse + stats.readySuites >
                  0 && (
                  <div className="ds-3d-card ds-fade-up rounded-[20px] p-5">
                    <h2 className="mb-3 font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                      {locale === "fr"
                        ? "FLUX OPÉRATIONNEL RÉCEPTION"
                        : "FRONT DESK OPERATIONS SNAPSHOT"}
                    </h2>
                    <div className="h-[180px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={[
                            { label: locale === "fr" ? "Arrivées" : "Arrivals Today", count: stats.arrivalsToday },
                            { label: locale === "fr" ? "Départs" : "Departures Today", count: stats.departuresToday },
                            { label: locale === "fr" ? "En séjour" : "In-House", count: stats.inHouse },
                            { label: locale === "fr" ? "Prêtes (INS)" : "Ready (INS)", count: stats.readySuites },
                          ]}
                          margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/70" />
                          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                          <Tooltip cursor={false} content={<DsChartTooltip valueFormatter={(v) => `${v}`} hideZero />} />
                          <Bar dataKey="count" maxBarSize={42} radius={[8, 8, 0, 0]} activeBar={{ fillOpacity: 1, stroke: "#FFF7ED", strokeWidth: 1 }}>
                            <Cell fill={getSemanticChartColor("ARRIVALS TODAY", 0)} />
                            <Cell fill={getSemanticChartColor("DEPARTURES TODAY", 4)} />
                            <Cell fill={getSemanticChartColor("IN-HOUSE", 6)} />
                            <Cell fill={getSemanticChartColor("SUITES READY", 1)} />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

              {/* Row 2: Filterable Dispatch Table */}
              <div className="ds-fade-up space-y-3">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dispatch filter">
                  {(
                    [
                      { id: "ALL", label: locale === "fr" ? "Toutes" : "All Stays" },
                      { id: "ARRIVALS", label: locale === "fr" ? "Arrivées" : "Arrivals Today" },
                      { id: "DEPARTURES", label: locale === "fr" ? "Départs" : "Departures Today" },
                      { id: "IN_HOUSE", label: locale === "fr" ? "En séjour" : "In-House" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-medium transition-all ${
                        filter === item.id
                          ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                          : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <EnterpriseDataTable
                  columns={columns}
                  data={filteredRows}
                  loading={loading}
                  pageSize={6}
                  searchPlaceholder={
                    locale === "fr"
                      ? "Rechercher client, chambre, date..."
                      : "Search guest, room, date..."
                  }
                  emptyTitle={
                    locale === "fr"
                      ? "Aucune réservation dans ce filtre"
                      : "No reservations match this filter"
                  }
                />
              </div>

              {/* Row 3: Live 7-State Floor Matrix + Shift Briefings */}
              <div className="ds-fade-up grid grid-cols-1 gap-5 xl:grid-cols-12">
                {floorTiles.length > 0 && (
                  <div className="xl:col-span-8 space-y-3">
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
                    <FloorRoomGrid
                      title={
                        locale === "fr"
                          ? "DISPONIBILITÉ 7 ÉTATS PAR ÉTAGE"
                          : "LIVE 7-STATE SUITE READINESS BY FLOOR"
                      }
                      rooms={floorTiles}
                      onSelectRoom={(tile) => {
                        const found = tile.roomPublicId ? roomByPublicId.get(tile.roomPublicId) : undefined
                        if (found) {
                          setOosReason("")
                          setSelectedRoomId(found.publicId)
                        }
                      }}
                    />
                  </div>
                )}

                <div
                  className={`ds-3d-card flex flex-col justify-between rounded-[20px] p-5 ${
                    floorTiles.length > 0 ? "xl:col-span-4" : "xl:col-span-12"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr" ? "CONSIGNES RÉCEPTION" : "SHIFT BRIEFINGS"}
                      </h2>
                      <Bell className="h-4 w-4 text-[#E08E45]" />
                    </div>

                    {announcements.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Aucune annonce active."
                          : "No active briefings for Front Desk."}
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {announcements.slice(0, 3).map((a) => (
                          <div
                            key={a.publicId}
                            className="rounded-xl border border-border/70 bg-muted/35 p-3 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-xs font-semibold text-foreground">{a.title}</p>
                              <span className="shrink-0 font-mono text-[9px] uppercase text-[#E08E45]">
                                {a.priority}
                              </span>
                            </div>
                            <p className="line-clamp-2 text-[11px] text-muted-foreground">{a.content}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <Link
                    href="/employee/announcements"
                    className="mt-4 inline-flex w-full items-center justify-center rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-medium text-foreground hover:border-[#E08E45]/40 transition-colors"
                  >
                    {locale === "fr" ? "Voir toutes les annonces" : "View All Announcements"}
                  </Link>
                </div>
              </div>
            </>
          ) : (
            <div className="ds-fade-up space-y-6">
              <div className="ds-3d-card rounded-[20px] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                      {locale === "fr" ? "MES TÂCHES RÉCEPTION" : "MY ASSIGNED TASKS"}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {locale === "fr"
                        ? "Suivi des préparations VIP et demandes de la réception"
                        : "Track VIP welcomes, room moves, and front-desk tasks"}
                    </p>
                  </div>
                  <ClipboardList className="h-4 w-4 text-[#E08E45]" />
                </div>

                {tasks.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                    {locale === "fr"
                      ? "Aucune tâche assignée pour le moment."
                      : "No Front Desk tasks assigned right now."}
                  </p>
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

              <ShiftCalendar shifts={shifts} leaveRequests={leaveRequests} locale={locale} />
            </div>
          )}
        </div>

        {/* Front Desk Room Tile Quick-Action Modal */}
        {selectedRoom && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={`Front Desk Actions for Room ${selectedRoom.number}`}
          >
            <div className="ds-3d-card w-full max-w-md rounded-[22px] p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    Room #{selectedRoom.number} · {selectedRoom.roomType}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {[selectedRoom.building, selectedRoom.wing, selectedRoom.floor !== null && selectedRoom.floor !== undefined ? `Floor ${selectedRoom.floor}` : null]
                      .filter(Boolean)
                      .join(" · ") || "Suite details"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRoomId(null)}
                  aria-label="Close modal"
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/35 px-3 py-2.5">
                <span className="font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                  Current Status
                </span>
                <StatusBadge status={resolveOperationalStatus(selectedRoom)} showCode />
              </div>

              <div className="space-y-2">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Available Actions
                </p>
                <div className="flex flex-wrap gap-2">
                  {(selectedRoom.allowedNextStatuses ?? [])
                    .filter((t) => t !== "OOS")
                    .map((target) => (
                      <button
                        key={target}
                        type="button"
                        disabled={Boolean(updatingRoomId)}
                        onClick={async () => {
                          const ok = await handleRoomTransition(
                            selectedRoom.publicId,
                            String(selectedRoom.number),
                            target,
                            `Move to ${target}`,
                          )
                          if (ok) setSelectedRoomId(null)
                        }}
                        className="rounded-xl border border-border bg-muted/40 px-3 py-1.5 font-mono text-xs font-semibold text-foreground hover:border-[#E08E45]/50 disabled:opacity-50"
                      >
                        → {target}
                      </button>
                    ))}
                  {(selectedRoom.allowedNextStatuses ?? []).filter((t) => t !== "OOS").length === 0 && (
                    <span className="text-xs text-muted-foreground">
                      No instant non-hold transitions available for your role.
                    </span>
                  )}
                </div>
              </div>

              {(selectedRoom.allowedNextStatuses ?? []).includes("OOS") && (
                <div className="space-y-2 border-t border-border/70 pt-3">
                  <label
                    htmlFor="fd-oos-reason"
                    className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    Temporary Hold (OOS — mandatory reason)
                  </label>
                  <input
                    id="fd-oos-reason"
                    type="text"
                    maxLength={160}
                    value={oosReason}
                    onChange={(e) => setOosReason(e.target.value)}
                    placeholder="e.g., VIP prep, touch-up, bulb replacement..."
                    className="ds-3d-recessed h-9 w-full rounded-xl px-3 text-xs text-foreground"
                  />
                  <button
                    type="button"
                    disabled={Boolean(updatingRoomId) || !oosReason.trim()}
                    onClick={async () => {
                      const ok = await handleRoomTransition(
                        selectedRoom.publicId,
                        String(selectedRoom.number),
                        "OOS",
                        "Hold OOS",
                        oosReason,
                      )
                      if (ok) setSelectedRoomId(null)
                    }}
                    className="w-full rounded-xl border border-rose-500/40 bg-rose-500/12 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                  >
                    Place Vacant Suite Out of Service (OOS)
                  </button>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedRoom
                    setSelectedRoomId(null)
                    setHistoryRoom(target)
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
                >
                  <History className="h-3.5 w-3.5" />
                  Status History
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRoomId(null)}
                  className="flex-1 rounded-xl border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        <RoomStatusHistoryModal room={historyRoom} onClose={() => setHistoryRoom(null)} />
      </StaffWorkspaceShell>
    </ProtectedRoute>
  )
}
