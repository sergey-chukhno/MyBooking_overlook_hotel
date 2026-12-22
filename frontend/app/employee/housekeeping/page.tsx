"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  AlertCircle,
  BedDouble,
  Bell,
  CheckCircle2,
  RefreshCw,
  Wrench,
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
import { StaffWorkspaceShell } from "@/components/employee/staff-workspace-shell"
import { ProtectedRoute } from "@/components/protected-route"
import {
  announcementApi,
  apiClient,
  type Announcement,
  type PaginatedResponse,
  type Room,
} from "@/lib/api"
import { useLocale } from "@/lib/i18n"
import { normalizeRoleForDisplay } from "@/lib/rbac"

interface RoomBoardRow {
  publicId: string
  number: string
  floor: string
  roomType: string
  capacity: number
  status: "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE"
  description: string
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

export default function HousekeepingWorkspacePage() {
  const { user, activePropertyPublicId } = useAuth()
  const { locale } = useLocale()

  const canonicalRole = normalizeRoleForDisplay(user?.role)
  const isMaintenance = canonicalRole === "MAINTENANCE"

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rooms, setRooms] = useState<Room[]>([])
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [updatingRoomId, setUpdatingRoomId] = useState<string | null>(null)

  const fetchBoardData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [roomsPage, announcementsPage] = await Promise.all([
        apiClient.get<PaginatedResponse<Room>>("/rooms/employee/search?page=0&size=250"),
        announcementApi
          .getVisibleAnnouncements(0, 4)
          .catch(() => ({ content: [] as Announcement[] })),
      ])

      setRooms(roomsPage?.content ?? [])
      setAnnouncements(announcementsPage?.content ?? [])
    } catch {
      setError("Failed to load property rooms from backend.")
      setRooms([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchBoardData()
  }, [fetchBoardData, activePropertyPublicId])

  const handleStatusChange = useCallback(
    async (roomPublicId: string, roomNumber: string, newStatus: "AVAILABLE" | "OUT_OF_SERVICE") => {
      setUpdatingRoomId(roomPublicId)
      try {
        await apiClient.put(`/rooms/employee/${roomPublicId}/status`, { newStatus })
        toast.success(`Room #${roomNumber} updated`, {
          description: `Status changed to ${newStatus.replace(/_/g, " ")}.`,
        })
        await fetchBoardData()
      } catch {
        toast.error(`Unable to update Room #${roomNumber}`, {
          description: "Your role or property assignment may not permit this transition.",
        })
      } finally {
        setUpdatingRoomId(null)
      }
    },
    [fetchBoardData],
  )

  const stats = useMemo(() => {
    const total = rooms.length
    const available = rooms.filter((r) => r.status === "AVAILABLE").length
    const occupied = rooms.filter((r) => r.status === "OCCUPIED").length
    const outOfService = rooms.filter((r) => r.status === "OUT_OF_SERVICE").length
    return { total, available, occupied, outOfService }
  }, [rooms])

  const floorTiles: FloorRoomTile[] = useMemo(
    () =>
      rooms.map((r) => ({
        roomNumber: String(r.number ?? r.publicId.slice(0, 4)),
        floor: deriveFloor(String(r.number ?? "101")),
        status: mapStatusToKeycap(r.status),
        suiteType: r.roomType,
      })),
    [rooms],
  )

  const tableRows: RoomBoardRow[] = useMemo(() => {
    const mapped = rooms.map((r) => ({
      publicId: r.publicId,
      number: String(r.number ?? "—"),
      floor: deriveFloor(String(r.number ?? "101")),
      roomType: r.roomType ?? "STANDARD",
      capacity: r.capacity ?? 2,
      status: r.status ?? "AVAILABLE",
      description: r.description ?? "",
    }))

    // Maintenance sees OUT_OF_SERVICE suites prioritized at the top
    if (isMaintenance) {
      return [...mapped].sort((a, b) =>
        a.status === "OUT_OF_SERVICE" ? -1 : b.status === "OUT_OF_SERVICE" ? 1 : 0,
      )
    }
    return mapped
  }, [isMaintenance, rooms])

  const columns: EnterpriseColumnDef<RoomBoardRow>[] = useMemo(
    () => [
      {
        accessorKey: "number",
        header: locale === "fr" ? "Chambre" : "Room",
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold tabular-nums">#{row.original.number}</span>
            <span className="font-mono text-[10px] text-muted-foreground">{row.original.floor}</span>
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
              ? "Tableau Maintenance & Ingénierie"
              : "Engineering & Maintenance Board"
            : locale === "fr"
              ? "Tableau Gouvernance & Étages"
              : "Housekeeping Turnover Board"
        }
        subtitle={
          isMaintenance
            ? locale === "fr"
              ? "Suivi des chambres hors service (OOO) et remise en disponibilité"
              : "Track out-of-service suites and return-to-service readiness"
            : locale === "fr"
              ? "État des chambres par étage en temps réel et consignes d'équipe"
              : "Real-time floor-by-floor room readiness and team briefings"
        }
        headerActions={
          <button
            type="button"
            onClick={() => void fetchBoardData()}
            className="ds-3d-card inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-foreground"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#E08E45]" />
            <span className="hidden sm:inline">{locale === "fr" ? "Actualiser" : "Refresh"}</span>
          </button>
        }
      >
        <div className="space-y-6">
          {/* Row 1: 4 Live Room Operations KPIs */}
          <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <BentoKpiCard
              label={locale === "fr" ? "TOTAL CHAMBRES" : "TOTAL SUITES"}
              value={stats.total}
              accent="default"
              loading={loading}
              icon={<BedDouble className="h-4 w-4" />}
            />
            <BentoKpiCard
              label={locale === "fr" ? "PRÊTES / DISPONIBLES" : "READY / AVAILABLE"}
              value={stats.available}
              accent="emerald"
              loading={loading}
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
            <BentoKpiCard
              label={locale === "fr" ? "OCCUPÉES" : "OCCUPIED"}
              value={stats.occupied}
              accent="copper"
              loading={loading}
              icon={<BedDouble className="h-4 w-4" />}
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
              {/* Row 2: Floor-by-Floor Room Status Grid + Live Team Briefings */}
              <div className="ds-fade-up grid grid-cols-1 gap-5 xl:grid-cols-12">
                {floorTiles.length > 0 ? (
                  <FloorRoomGrid
                    className="xl:col-span-8"
                    title={
                      locale === "fr"
                        ? "MATRICE DES CHAMBRES PAR ÉTAGE"
                        : "FLOOR-BY-FLOOR ROOM MATRIX"
                    }
                    rooms={floorTiles}
                    onSelectRoom={(tile) =>
                      toast.info(`Room #${tile.roomNumber} (${tile.floor})`, {
                        description: `${tile.suiteType ?? "Suite"} · Status: ${tile.status}`,
                      })
                    }
                  />
                ) : (
                  <div className="ds-3d-card flex flex-col items-center justify-center gap-2 rounded-[20px] p-8 text-center xl:col-span-8">
                    <BedDouble className="h-6 w-6 text-muted-foreground" />
                    <p className="text-sm font-medium text-foreground">
                      {locale === "fr"
                        ? "Aucune chambre assignée à cet établissement"
                        : "No suites found for this property"}
                    </p>
                  </div>
                )}

                <div className="ds-3d-card flex flex-col justify-between rounded-[20px] p-5 xl:col-span-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr" ? "CONSIGNES D'ÉQUIPE" : "TEAM BRIEFINGS"}
                      </h2>
                      <Bell className="h-4 w-4 text-[#E08E45]" />
                    </div>

                    {announcements.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Aucune annonce active pour votre équipe."
                          : "No active briefings for your department."}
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
                              <StatusBadge
                                status={a.priority === "URGENT" || a.priority === "HIGH" ? "P1" : "P3"}
                                label={a.priority}
                              />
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
                    className="mt-4 inline-flex w-full items-center justify-center rounded-xl border border-border bg-muted/50 px-3 py-2 text-xs font-medium text-foreground hover:bg-muted transition-colors"
                  >
                    {locale === "fr" ? "Voir toutes les annonces" : "Open All Announcements"}
                  </Link>
                </div>
              </div>

              {/* Row 3: Live Room Turnover Table */}
              <EnterpriseDataTable
                columns={columns}
                data={tableRows}
                loading={loading}
                pageSize={8}
                searchPlaceholder={
                  locale === "fr"
                    ? "Rechercher chambre, catégorie, statut..."
                    : "Search room number, category, status..."
                }
                emptyTitle={
                  locale === "fr" ? "Aucune chambre trouvée" : "No rooms found for this property"
                }
              />
            </>
          )}
        </div>
      </StaffWorkspaceShell>
    </ProtectedRoute>
  )
}
