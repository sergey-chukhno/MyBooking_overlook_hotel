"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  AlertCircle,
  BedDouble,
  Bell,
  CalendarCheck2,
  LogIn,
  LogOut as LogOutIcon,
  RefreshCw,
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
  type Reservation,
  type Room,
} from "@/lib/api"
import { useLocale } from "@/lib/i18n"

type DispatchFilter = "ALL" | "ARRIVALS" | "DEPARTURES" | "IN_HOUSE"

interface DispatchRow {
  id: string
  roomNumber: string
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

  const [filter, setFilter] = useState<DispatchFilter>("ALL")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [announcements, setAnnouncements] = useState<Announcement[]>([])

  const fetchFrontDeskData = useCallback(async () => {
    setLoading(true)
    setError(null)
    let failures = 0

    try {
      const [resPage, roomsPage, annPage] = await Promise.all([
        apiClient
          .get<PaginatedResponse<Reservation>>("/employee/reservations/search?page=0&size=250")
          .catch(() => {
            failures += 1
            return { content: [] as Reservation[] }
          }),
        apiClient
          .get<PaginatedResponse<Room>>("/rooms/employee/search?page=0&size=250")
          .catch(() => {
            failures += 1
            return { content: [] as Room[] }
          }),
        announcementApi
          .getVisibleAnnouncements(0, 4)
          .catch(() => ({ content: [] as Announcement[] })),
      ])

      if (failures === 2) {
        setError("Failed to load front desk reservations and room availability from backend.")
        return
      }

      setReservations(resPage?.content ?? [])
      setRooms(roomsPage?.content ?? [])
      setAnnouncements(annPage?.content ?? [])
    } catch {
      setError("Unable to load Front Desk dispatch data.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchFrontDeskData()
  }, [fetchFrontDeskData, activePropertyPublicId])

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), [])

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

    return filtered.map((r) => ({
      id: String(r.publicId ?? r.id),
      roomNumber: String(r.roomNumber ?? r.roomId ?? "—"),
      guestName: r.clientName ?? r.clientEmail ?? `Client #${r.clientId ?? "—"}`,
      checkIn: (r.checkIn ?? "").slice(0, 10) || "—",
      checkOut: (r.checkOut ?? "").slice(0, 10) || "—",
      status: r.status ?? "PENDING",
      totalPrice: Number(r.totalPrice) || 0,
    }))
  }, [filter, reservations, todayIso])

  const floorTiles: FloorRoomTile[] = useMemo(
    () =>
      rooms.slice(0, 32).map((r) => ({
        roomNumber: String(r.number ?? r.publicId.slice(0, 4)),
        floor: deriveFloor(String(r.number ?? "101")),
        status: mapStatusToKeycap(r.status),
        suiteType: r.roomType,
      })),
    [rooms],
  )

  const columns: EnterpriseColumnDef<DispatchRow>[] = useMemo(
    () => [
      {
        accessorKey: "roomNumber",
        header: locale === "fr" ? "Chambre" : "Room",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-bold tabular-nums">#{row.original.roomNumber}</span>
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
        header: locale === "fr" ? "Statut" : "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: "totalPrice",
        header: "Total",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums">
            ${row.original.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
        ),
      },
    ],
    [locale],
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
            : "Today's arrivals, departures, in-house guests, and live suite readiness"
        }
        headerActions={
          <button
            type="button"
            onClick={() => void fetchFrontDeskData()}
            className="ds-3d-card inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-foreground"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#E08E45]" />
            <span className="hidden sm:inline">{locale === "fr" ? "Actualiser" : "Refresh"}</span>
          </button>
        }
      >
        <div className="space-y-6">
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
          ) : (
            <>
              {/* Row 2: Filterable Arrivals/Departures Dispatch Table */}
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

              {/* Row 3: Live Suite Availability Matrix + Shift Briefings */}
              <div className="ds-fade-up grid grid-cols-1 gap-5 xl:grid-cols-12">
                {floorTiles.length > 0 && (
                  <FloorRoomGrid
                    className="xl:col-span-8"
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
                )}

                <div
                  className={`ds-3d-card flex flex-col justify-between rounded-[20px] p-5 ${
                    floorTiles.length > 0 ? "xl:col-span-4" : "xl:col-span-12"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                        {locale === "fr" ? "ANNONCES RÉCEPTION" : "SHIFT BRIEFINGS"}
                      </h2>
                      <Bell className="h-4 w-4 text-[#E08E45]" />
                    </div>

                    {announcements.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        {locale === "fr"
                          ? "Aucune annonce active."
                          : "No active announcements for this property."}
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {announcements.slice(0, 3).map((a) => (
                          <div
                            key={a.publicId}
                            className="rounded-xl border border-border/70 bg-muted/35 p-3 space-y-1"
                          >
                            <p className="truncate text-xs font-semibold text-foreground">
                              {a.title}
                            </p>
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
            </>
          )}
        </div>
      </StaffWorkspaceShell>
    </ProtectedRoute>
  )
}
