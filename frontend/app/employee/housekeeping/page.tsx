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
  apiClient,
  dashboardBffApi,
  employeeApi,
  type Announcement,
  type EmployeeLeaveRequest,
  type EmployeeShift,
  type EmployeeTask,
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
  status: "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE"
  description: string
}

function deriveFloor(roomNumber: string): string {
  const digits = roomNumber.replace(/\D/g, "")
  if (digits.length >= 3) {
    return `F${digits[0]}`
  }
  return "F1"
}

function mapStatusToKeycap(status?: string): RoomKeycapStatus {
  if (status === "OCCUPIED") return "OC"
  if (status === "OUT_OF_SERVICE") return "OOO"
  return "INS"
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

  // Compact Quick Room Issue / Status Modal for Housekeeping Attendants
  const [showIssueModal, setShowIssueModal] = useState(false)
  const [issueRoomId, setIssueRoomId] = useState("")
  const [issueTargetStatus, setIssueTargetStatus] = useState<"OUT_OF_SERVICE" | "AVAILABLE">(
    "OUT_OF_SERVICE",
  )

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
      const firstReportable = loadedRooms.find((r) => r.status !== "OCCUPIED")
      setTasks(payload.data.tasks as unknown as EmployeeTask[])
      setShifts(payload.data.shifts as unknown as EmployeeShift[])
      setLeaveRequests(payload.data.leaveRequests as unknown as EmployeeLeaveRequest[])
      setRooms(loadedRooms)
      setAnnouncements(payload.data.announcements as unknown as Announcement[])
      if (firstReportable) {
        setIssueRoomId((prev) => prev || firstReportable.publicId)
      }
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

  const handleStatusChange = useCallback(
    async (roomPublicId: string, roomNumber: string, newStatus: "AVAILABLE" | "OUT_OF_SERVICE") => {
      setUpdatingRoomId(roomPublicId)
      try {
        await apiClient.put(`/rooms/employee/${roomPublicId}/status`, { newStatus })
        toast.success(`Room #${roomNumber} updated`, {
          description: `Status changed to ${newStatus.replace(/_/g, " ")}.`,
        })
        await fetchBoardData()
      } catch (err) {
        const apiErr = err as { detail?: string; message?: string }
        const reason =
          apiErr?.detail ||
          apiErr?.message ||
          "Your role or property assignment may not permit this transition."
        toast.error(`Unable to update Room #${roomNumber}`, {
          description: reason,
        })
      } finally {
        setUpdatingRoomId(null)
      }
    },
    [fetchBoardData],
  )

  const reportableRooms = useMemo(
    () =>
      rooms.filter((r) =>
        issueTargetStatus === "OUT_OF_SERVICE"
          ? r.status === "AVAILABLE"
          : r.status === "OUT_OF_SERVICE",
      ),
    [issueTargetStatus, rooms],
  )

  const handleToggleIssueTarget = (nextTarget: "OUT_OF_SERVICE" | "AVAILABLE") => {
    setIssueTargetStatus(nextTarget)
    const eligible = rooms.filter((r) =>
      nextTarget === "OUT_OF_SERVICE"
        ? r.status === "AVAILABLE"
        : r.status === "OUT_OF_SERVICE",
    )
    setIssueRoomId(eligible[0]?.publicId ?? "")
  }

  const handleQuickIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetRoom = reportableRooms.find((r) => r.publicId === issueRoomId)
    if (!targetRoom) return
    await handleStatusChange(targetRoom.publicId, String(targetRoom.number), issueTargetStatus)
    setShowIssueModal(false)
  }

  const stats = useMemo(() => {
    const openTasks = tasks.filter((t) => t.status !== "DONE").length
    const completedTasks = tasks.filter((t) => t.status === "DONE").length
    const outOfService = rooms.filter((r) => r.status === "OUT_OF_SERVICE").length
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
    return { openTasks, completedTasks, outOfService, nextShiftLabel, nextShiftDate }
  }, [locale, rooms, shifts, tasks])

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
        roomNumber: String(r.number ?? r.publicId.slice(0, 4)),
        floor: r.floor !== null && r.floor !== undefined ? `F${r.floor}` : deriveFloor(String(r.number ?? "101")),
        status: mapStatusToKeycap(r.status),
        suiteType: r.building ? `${r.building} · ${r.roomType}` : r.roomType,
      })),
    [scopedRooms],
  )

  const tableRows: RoomBoardRow[] = useMemo(() => {
    const mapped = scopedRooms.map((r) => {
      const floorCode = r.floor !== null && r.floor !== undefined ? `F${r.floor}` : deriveFloor(String(r.number ?? "101"))
      const location = [r.building, r.wing, floorCode].filter(Boolean).join(" · ")
      return {
        publicId: r.publicId,
        number: String(r.number ?? "—"),
        floor: floorCode,
        location,
        roomType: r.roomType ?? "STANDARD",
        capacity: r.capacity ?? 2,
        status: r.status ?? "AVAILABLE",
        description: r.description ?? "",
      }
    })

    return [...mapped].sort((a, b) =>
      a.status === "OUT_OF_SERVICE" ? -1 : b.status === "OUT_OF_SERVICE" ? 1 : 0,
    )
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
        accessorKey: "status",
        header: locale === "fr" ? "Statut" : "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: locale === "fr" ? "Action Rapide" : "Quick Action",
        enableSorting: false,
        cell: ({ row }) => {
          const isBusy = updatingRoomId === row.original.publicId
          const isOos = row.original.status === "OUT_OF_SERVICE"
          return (
            <div className="flex items-center gap-1.5">
              {isOos ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void handleStatusChange(row.original.publicId, row.original.number, "AVAILABLE")
                  }
                  className="rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
                >
                  {isBusy ? "..." : locale === "fr" ? "Remettre en service" : "Mark Ready"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy || row.original.status === "OCCUPIED"}
                  onClick={() =>
                    void handleStatusChange(
                      row.original.publicId,
                      row.original.number,
                      "OUT_OF_SERVICE",
                    )
                  }
                  className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-500/20 disabled:opacity-40 dark:text-rose-300"
                >
                  {isBusy ? "..." : locale === "fr" ? "Hors service (OOO)" : "Flag OOO"}
                </button>
              )}
            </div>
          )
        },
      },
    ],
    [handleStatusChange, locale, updatingRoomId],
  )

  return (
    <ProtectedRoute requiredRole="EMPLOYEE">
      <StaffWorkspaceShell
        title={
          isMaintenance
            ? locale === "fr"
              ? "Maintenance — Tâches & Suites OOO"
              : "Engineering Shift Workspace"
            : locale === "fr"
              ? "Mon Poste Gouvernance"
              : "Housekeeping Shift Workspace"
        }
        subtitle={
          isMaintenance
            ? locale === "fr"
              ? "Vos interventions assignées, horaires de quart et suites hors service"
              : "Your assigned work orders, shift schedule, and out-of-service suites"
            : locale === "fr"
              ? "Vos tâches du jour, calendrier de quart et consignes d'équipe"
              : "Your assigned shift tasks, schedule calendar, and team briefings"
        }
        headerActions={
          !isMaintenance && rooms.some((r) => r.status === "AVAILABLE" || r.status === "OUT_OF_SERVICE") ? (
            <button
              type="button"
              onClick={() => {
                handleToggleIssueTarget(issueTargetStatus)
                setShowIssueModal(true)
              }}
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
          {/* Row 1: 4 Attendant-Focused Shift KPIs */}
          <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <BentoKpiCard
              label={locale === "fr" ? "MES TÂCHES OUVERTES" : "MY OPEN TASKS"}
              value={stats.openTasks}
              accent="copper"
              loading={loading}
              icon={<ClipboardList className="h-4 w-4" />}
            />
            <BentoKpiCard
              label={locale === "fr" ? "TERMINÉES" : "COMPLETED"}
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
              label={locale === "fr" ? "HORS SERVICE (OOO)" : "OUT OF SERVICE"}
              value={stats.outOfService}
              accent={stats.outOfService > 0 ? "rose" : "emerald"}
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
                          ? "Votre responsable publiera ici vos priorités de ménage."
                          : "Your Property Manager will assign cleaning priorities here."}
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
                                <p className="text-sm font-medium text-foreground">
                                  {task.title}
                                </p>
                                <StatusBadge status={task.status} />
                              </div>
                              {task.description && (
                                <p className="text-xs text-muted-foreground">
                                  {task.description}
                                </p>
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

                {/* Department Briefings */}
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

              {/* Row 3: Full-Width Enterprise Interactive Shift & Leave Calendar */}
              <div className="ds-fade-up">
                <ShiftCalendar shifts={shifts} leaveRequests={leaveRequests} locale={locale} />
              </div>

              {/* Row 3: Full-hotel Floor Matrix & OOO triage reserved strictly for Maintenance */}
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
                          ? "MATRICE DES SUITES HORS SERVICE"
                          : "OUT-OF-SERVICE & FLOOR MATRIX"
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
                        ? "Rechercher par chambre, étage ou catégorie..."
                        : "Search by room #, floor, or suite type..."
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

        {/* Compact Quick Room Issue / Status Modal for Housekeeping Attendants */}
        {showIssueModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Report Room Issue or Status"
          >
            <form
              onSubmit={handleQuickIssueSubmit}
              className="ds-3d-card w-full max-w-md rounded-[22px] p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    {locale === "fr" ? "Signaler un Problème Chambre" : "Report Room Issue / Status"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {locale === "fr"
                      ? "Signalez une suite hors service (OOO) ou remettez-la disponible."
                      : "Flag a suite out of service for Engineering or mark it ready."}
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

              <div className="space-y-2">
                <label className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {locale === "fr" ? "Action" : "Action"}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleIssueTarget("OUT_OF_SERVICE")}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      issueTargetStatus === "OUT_OF_SERVICE"
                        ? "border-rose-500/60 bg-rose-500/18 text-rose-700 dark:text-rose-300"
                        : "border-border bg-muted/30 text-muted-foreground"
                    }`}
                  >
                    Flag OOO
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleIssueTarget("AVAILABLE")}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      issueTargetStatus === "AVAILABLE"
                        ? "border-emerald-500/60 bg-emerald-500/18 text-emerald-700 dark:text-emerald-300"
                        : "border-border bg-muted/30 text-muted-foreground"
                    }`}
                  >
                    Mark Ready
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {locale === "fr" ? "Chambre" : "Suite"}
                </label>
                {reportableRooms.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground">
                    {issueTargetStatus === "OUT_OF_SERVICE"
                      ? "No available suites to flag out of service."
                      : "No out-of-service suites to mark ready."}
                  </p>
                ) : (
                  <select
                    value={issueRoomId}
                    onChange={(e) => setIssueRoomId(e.target.value)}
                    className="ds-3d-recessed h-9 w-full rounded-xl px-3 text-xs font-medium text-foreground"
                  >
                    {reportableRooms.map((r) => (
                      <option key={r.publicId} value={r.publicId}>
                        Room #{r.number} ({r.roomType}) — {r.status}
                      </option>
                    ))}
                  </select>
                )}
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
                  disabled={Boolean(updatingRoomId) || reportableRooms.length === 0 || !issueRoomId}
                  className="ds-3d-copper-btn rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                >
                  {updatingRoomId
                    ? "Updating..."
                    : locale === "fr"
                      ? "Mettre à jour"
                      : "Update Status"}
                </button>
              </div>
            </form>
          </div>
        )}
      </StaffWorkspaceShell>
    </ProtectedRoute>
  )
}
