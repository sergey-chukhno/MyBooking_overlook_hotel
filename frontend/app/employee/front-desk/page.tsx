"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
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
  LogIn,
  LogOut as LogOutIcon,
  Play,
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
import {
  apiClient,
  dashboardBffApi,
  employeeApi,
  type Announcement,
  type EmployeeLeaveRequest,
  type EmployeeShift,
  type EmployeeTask,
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
  roomStatus: string
  guestName: string
  checkIn: string
  checkOut: string
  status: string
  totalPrice: number
}

function mapStatusToKeycap(status: string | undefined): RoomKeycapStatus {
  const s = (status ?? "").toUpperCase()
  if (s === "AVAILABLE") return "INS"
  if (s === "OCCUPIED") return "OC"
  if (s === "OUT_OF_SERVICE") return "OOO"
  return "VD"
}

function deriveFloor(roomNumber: string): string {
  const digits = roomNumber.replace(/\D/g, "")
  return digits.length >= 3 ? `F${digits[0]}` : "F1"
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

  const fetchFrontDeskData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const payload = await dashboardBffApi.getStaffDashboard()
      const coreSections = [
        payload.sections.reservations,
        payload.sections.rooms,
      ]
      const attempted = coreSections.filter((s) => s.status !== "skipped").length
      const failures = coreSections.filter((s) => s.status === "error").length

      if (attempted > 0 && failures === attempted) {
        setError("Failed to load front desk reservations and room availability from backend.")
        return
      }

      setReservations(payload.data.reservations as unknown as Reservation[])
      setRooms(payload.data.rooms as unknown as Room[])
      setAnnouncements(payload.data.announcements as unknown as Announcement[])
      setTasks(payload.data.tasks as unknown as EmployeeTask[])
      setShifts(payload.data.shifts as unknown as EmployeeShift[])
      setLeaveRequests(payload.data.leaveRequests as unknown as EmployeeLeaveRequest[])
    } catch {
      setError("Unable to load Front Desk dispatch data.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchFrontDeskData()
  }, [fetchFrontDeskData, activePropertyPublicId])

  const handleRoomCheckTransition = useCallback(
    async (
      roomPublicId: string,
      roomNumber: string,
      newStatus: "OCCUPIED" | "AVAILABLE",
      actionLabel: string,
    ) => {
      if (!roomPublicId) {
        toast.error(`Cannot resolve room record for Room #${roomNumber}`)
        return
      }
      setUpdatingRoomId(roomPublicId)
      try {
        await apiClient.put(`/rooms/employee/${roomPublicId}/status`, { newStatus })
        toast.success(`${actionLabel} — Room #${roomNumber}`, {
          description:
            newStatus === "OCCUPIED"
              ? "Guest checked in. Suite marked OCCUPIED."
              : "Guest checked out. Suite marked AVAILABLE.",
        })
        await fetchFrontDeskData()
      } catch (err) {
        const apiErr = err as { detail?: string; message?: string }
        toast.error(`${actionLabel} failed for Room #${roomNumber}`, {
          description:
            apiErr?.detail || apiErr?.message || "Unable to update suite occupancy status.",
        })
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
    for (const r of rooms) {
      map.set(r.publicId, r)
    }
    return map
  }, [rooms])

  const roomByNumber = useMemo(() => {
    const map = new Map<string, Room>()
    for (const r of rooms) {
      map.set(String(r.number), r)
    }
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
    const readySuites = rooms.filter((r) => r.status === "AVAILABLE").length
    return { arrivalsToday, departuresToday, inHouse, readySuites }
  }, [reservations, rooms, todayIso])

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
        roomStatus: matchedRoom?.status ?? "AVAILABLE",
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
      roomNumber: String(r.number ?? r.publicId.slice(0, 4)),
      floor: r.floor !== null && r.floor !== undefined ? `F${r.floor}` : deriveFloor(String(r.number ?? "101")),
      status: mapStatusToKeycap(r.status),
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
            <StatusBadge status={row.original.roomStatus} />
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
          const isOccupied = row.original.roomStatus === "OCCUPIED"
          const isOoo = row.original.roomStatus === "OUT_OF_SERVICE"
          const isBusy = updatingRoomId === row.original.roomPublicId

          if (!isConfirmed || !row.original.roomPublicId || isOoo) {
            return <span className="font-mono text-[11px] text-muted-foreground">—</span>
          }

          return isOccupied ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void handleRoomCheckTransition(
                  row.original.roomPublicId,
                  row.original.roomNumber,
                  "AVAILABLE",
                  "Check-Out",
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-300"
            >
              <LogOutIcon className="h-3 w-3" />
              {isBusy ? "..." : locale === "fr" ? "Départ" : "Check Out"}
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void handleRoomCheckTransition(
                  row.original.roomPublicId,
                  row.original.roomNumber,
                  "OCCUPIED",
                  "Check-In",
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
            >
              <LogIn className="h-3 w-3" />
              {isBusy ? "..." : locale === "fr" ? "Arrivée" : "Check In"}
            </button>
          )
        },
      },
    ],
    [handleRoomCheckTransition, locale, updatingRoomId],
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
            ? "Arrivées du jour, départs, séjours en cours et disponibilité des chambres"
            : "Today's arrivals, departures, check-in/out controls, and live suite readiness"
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
                  label={locale === "fr" ? "SUITES PRÊTES" : "SUITES READY"}
                  value={stats.readySuites}
                  subtitle={`${rooms.length} ${locale === "fr" ? "chambres totales" : "total rooms"}`}
                  accent="emerald"
                  loading={loading}
                  icon={<BedDouble className="h-4 w-4" />}
                />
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
                            {
                              label: locale === "fr" ? "Arrivées" : "Arrivals Today",
                              count: stats.arrivalsToday,
                              fill: getSemanticChartColor("ARRIVALS TODAY", 0),
                            },
                            {
                              label: locale === "fr" ? "Départs" : "Departures Today",
                              count: stats.departuresToday,
                              fill: getSemanticChartColor("DEPARTURES TODAY", 4),
                            },
                            {
                              label: locale === "fr" ? "En séjour" : "In-House",
                              count: stats.inHouse,
                              fill: getSemanticChartColor("IN-HOUSE", 6),
                            },
                            {
                              label: locale === "fr" ? "Suites Prêtes" : "Suites Ready",
                              count: stats.readySuites,
                              fill: getSemanticChartColor("SUITES READY", 1),
                            },
                          ]}
                          margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="currentColor"
                            className="text-border/70"
                          />
                          <XAxis
                            dataKey="label"
                            tickLine={false}
                            axisLine={false}
                            tick={{
                              fill: "currentColor",
                              fontSize: 11,
                              fontFamily: "var(--font-mono)",
                            }}
                            className="text-muted-foreground"
                          />
                          <YAxis
                            allowDecimals={false}
                            tickLine={false}
                            axisLine={false}
                            tick={{
                              fill: "currentColor",
                              fontSize: 11,
                              fontFamily: "var(--font-mono)",
                            }}
                            className="text-muted-foreground"
                          />
                          <Tooltip
                            cursor={false}
                            content={<DsChartTooltip valueFormatter={(v) => `${v}`} hideZero />}
                          />
                          <Bar
                            dataKey="count"
                            maxBarSize={42}
                            radius={[8, 8, 0, 0]}
                            activeBar={{ fillOpacity: 1, stroke: "#FFF7ED", strokeWidth: 1 }}
                          >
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

              {/* Row 2: Filterable Arrivals/Departures Dispatch Table with Check In / Check Out */}
              <div className="ds-fade-up space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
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

              {/* Row 3: Live Suite Availability Matrix + Front Desk Briefings */}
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
                          ? "DISPONIBILITÉ DES SUITES PAR ÉTAGE"
                          : "LIVE SUITE READINESS BY FLOOR"
                      }
                      rooms={floorTiles}
                      onSelectRoom={(tile) =>
                        toast.info(`Room #${tile.roomNumber} (${tile.floor})`, {
                          description: `${tile.suiteType ?? "Suite"} · Status: ${tile.status}`,
                        })
                      }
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
                    className="mt-4 inline-flex w-full items-center justify-center rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-medium text-foreground hover:border-[#E08E45]/40 transition-colors"
                  >
                    {locale === "fr" ? "Voir toutes les annonces" : "View All Announcements"}
                  </Link>
                </div>
              </div>
            </>
          ) : (
            <div className="ds-fade-up space-y-6">
              {/* My Assigned Front Desk Tasks */}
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

              {/* Full-Width Enterprise Shift & Leave Calendar */}
              <ShiftCalendar shifts={shifts} leaveRequests={leaveRequests} locale={locale} />
            </div>
          )}
        </div>
      </StaffWorkspaceShell>
    </ProtectedRoute>
  )
}
