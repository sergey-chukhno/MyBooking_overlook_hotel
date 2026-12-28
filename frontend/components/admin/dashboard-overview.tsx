"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { toast } from "sonner"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  AlertCircle,
  BedDouble,
  Building2,
  CalendarDays,
  DollarSign,
  Inbox,
  RefreshCw,
  Sparkles,
  Users,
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
import { useLocale } from "@/lib/i18n"
import {
  canViewEvents,
  canViewFeedback,
  canViewReservations,
  canViewRooms,
  canViewUsers,
  getEventCategoryBadgeClass,
} from "@/lib/rbac"
import {
  dashboardBffApi,
  type Event,
  type Feedback,
  type Reservation,
  type Room,
  type User,
} from "@/lib/api"

interface RevenuePoint {
  date: string
  revenue: number
}

interface ReservationLedgerRow {
  id: string
  roomNumber: string
  guestName: string
  checkIn: string
  checkOut: string
  status: string
  totalPrice: number
  currency: string
}

interface EventLedgerRow {
  id: string
  title: string
  category: string
  date: string
  capacity: number
  price: number
  currency: string
}

function mapRoomStatusToKeycap(status: string | undefined): RoomKeycapStatus {
  const normalized = (status ?? "").trim().toUpperCase()
  if (normalized === "AVAILABLE" || normalized === "INS" || normalized === "VC") return "INS"
  if (normalized === "OCCUPIED" || normalized === "OC") return "OC"
  if (normalized === "OUT_OF_SERVICE" || normalized === "OOO" || normalized === "OOS") return "OOO"
  return "VD"
}

function deriveFloorLabel(roomNumber: string): string {
  const digits = roomNumber.replace(/\D/g, "")
  if (digits.length >= 3) {
    return `F${digits[0]}`
  }
  return "F1"
}

export function DashboardOverview() {
  const router = useRouter()
  const { resolvedTheme } = useTheme()
  const { user, activePropertyPublicId } = useAuth()
  const { locale } = useLocale()

  const allowReservations = canViewReservations(user?.role)
  const allowRooms = canViewRooms(user?.role)
  const allowEvents = canViewEvents(user?.role)
  const allowFeedback = canViewFeedback(user?.role)
  const allowUsers = canViewUsers(user?.role)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [events, setEvents] = useState<Event[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([])
  const [roomsSectionOk, setRoomsSectionOk] = useState(false)
  const [reservationsSectionOk, setReservationsSectionOk] = useState(false)
  const [failedSourcesCount, setFailedSourcesCount] = useState(0)

  const fetchDashboardData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const payload = await dashboardBffApi.getAdminDashboard("command")
      const coreSections = [
        payload.sections.reservations,
        payload.sections.rooms,
        payload.sections.events,
        payload.sections.feedback,
        payload.sections.users,
      ]
      const attemptedSources = coreSections.filter((s) => s.status !== "skipped").length
      const failedCount = coreSections.filter((s) => s.status === "error").length

      if (attemptedSources > 0 && failedCount === attemptedSources) {
        setError("Unable to reach backend dashboard APIs. Check connectivity or role permissions.")
        return
      }

      setReservations(payload.data.reservations as unknown as Reservation[])
      setRooms(payload.data.rooms as unknown as Room[])
      setEvents(payload.data.events as unknown as Event[])
      setUsers(payload.data.users as unknown as User[])
      setFeedbacks(payload.data.feedback as unknown as Feedback[])
      setRoomsSectionOk(payload.sections.rooms.status === "ok")
      setReservationsSectionOk(payload.sections.reservations.status === "ok")
      setFailedSourcesCount(failedCount)
    } catch {
      setError("Failed to load executive dashboard data from backend.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchDashboardData()
  }, [fetchDashboardData, activePropertyPublicId])

  const scopedRoomPublicIds = useMemo(() => {
    const ids = new Set<string>()
    for (const r of rooms) {
      if (r.publicId) ids.add(r.publicId)
    }
    return ids
  }, [rooms])

  const scopedReservations = useMemo(() => {
    if (!roomsSectionOk) return reservations
    return reservations.filter((r) => Boolean(r.roomPublicId && scopedRoomPublicIds.has(r.roomPublicId)))
  }, [reservations, roomsSectionOk, scopedRoomPublicIds])

  const scopedPendingFeedbackCount = useMemo(() => {
    const relevantFeedbacks =
      roomsSectionOk && reservationsSectionOk
        ? (() => {
            const resIds = new Set<string>()
            for (const r of scopedReservations) {
              if (r.publicId) resIds.add(r.publicId)
            }
            return feedbacks.filter((f) =>
              Boolean(f.reservationPublicId && resIds.has(f.reservationPublicId)),
            )
          })()
        : feedbacks
    return relevantFeedbacks.filter((f) => !f.replies || f.replies.length === 0).length
  }, [feedbacks, reservationsSectionOk, roomsSectionOk, scopedReservations])

  const metrics = useMemo(() => {
    const confirmed = scopedReservations.filter((r) => r.status === "CONFIRMED")
    const roomRevenue = confirmed.reduce((sum, r) => sum + (Number(r.totalPrice) || 0), 0)
    const eventRevenue = events.reduce((sum, e) => sum + (Number(e.price) || 0), 0)
    const totalRevenue = roomRevenue + eventRevenue

    const adr = confirmed.length > 0 ? roomRevenue / confirmed.length : 0

    const totalRooms = rooms.length
    const today = new Date()
    const occupiedByStatus = rooms.filter((r) => r.status === "OCCUPIED").length
    const activeStays = confirmed.filter((r) => {
      const checkIn = new Date(r.checkIn)
      const checkOut = new Date(r.checkOut)
      return checkIn <= today && checkOut >= today
    }).length
    const occupiedRooms = Math.min(totalRooms, Math.max(occupiedByStatus, activeStays))
    const occupancyRate = totalRooms > 0 ? (occupiedRooms / totalRooms) * 100 : 0

    const weekAgo = new Date()
    weekAgo.setDate(weekAgo.getDate() - 7)
    const recentBookings = scopedReservations.filter(
      (r) => r.createdAt && new Date(r.createdAt) >= weekAgo,
    ).length

    const clientCount = users.filter((u) => u.role === "CLIENT").length
    const staffCount = users.length - clientCount

    // Group confirmed revenue by check-in date for real Recharts area series
    const byDate = new Map<string, number>()
    for (const r of confirmed) {
      const key = (r.checkIn ?? "").slice(0, 10)
      if (!key) continue
      byDate.set(key, (byDate.get(key) ?? 0) + (Number(r.totalPrice) || 0))
    }
    const revenueSeries: RevenuePoint[] = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([date, revenue]) => ({ date, revenue }))

    const sparkline = revenueSeries.length >= 2 ? revenueSeries.map((p) => p.revenue) : undefined

    const totalEventCapacity = events.reduce(
      (sum, e) => sum + (Number(e.capacity ?? e.maxCapacity) || 0),
      0,
    )
    const eventTypeCount = new Set(events.map((e) => e.eventType || "GENERAL")).size

    return {
      roomRevenue,
      eventRevenue,
      totalRevenue,
      adr,
      confirmedCount: confirmed.length,
      totalEventCapacity,
      eventTypeCount,
      totalRooms,
      occupiedRooms,
      occupancyRate,
      recentBookings,
      totalUsers: users.length,
      clientCount,
      staffCount,
      revenueSeries,
      sparkline,
    }
  }, [events, rooms, scopedReservations, users])

  const floorTiles: FloorRoomTile[] = useMemo(
    () =>
      rooms.slice(0, 32).map((room) => ({
        roomNumber: String(room.number ?? room.id),
        floor:
          room.floor !== null && room.floor !== undefined
            ? `F${room.floor}`
            : deriveFloorLabel(String(room.number ?? "101")),
        status: mapRoomStatusToKeycap(room.status),
        suiteType: room.roomType,
      })),
    [rooms],
  )

  const ledgerRows: ReservationLedgerRow[] = useMemo(
    () =>
      scopedReservations.slice(0, 50).map((r) => ({
        id: String(r.publicId ?? r.id),
        roomNumber: String(r.roomNumber ?? r.roomId ?? "—"),
        guestName: r.clientName ?? r.clientEmail ?? `Client #${r.clientId ?? "—"}`,
        checkIn: (r.checkIn ?? "").slice(0, 10) || "—",
        checkOut: (r.checkOut ?? "").slice(0, 10) || "—",
        status: r.status ?? "PENDING",
        totalPrice: Number(r.totalPrice) || 0,
        currency: r.currency ?? "USD",
      })),
    [scopedReservations],
  )

  const ledgerColumns: EnterpriseColumnDef<ReservationLedgerRow>[] = useMemo(
    () => [
      {
        accessorKey: "roomNumber",
        header: locale === "fr" ? "Chambre" : "Room",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-bold text-foreground tabular-nums">
            #{row.original.roomNumber}
          </span>
        ),
      },
      {
        accessorKey: "guestName",
        header: locale === "fr" ? "Client" : "Guest",
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.guestName}</span>,
      },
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
        header: locale === "fr" ? "Total" : "Total",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
            ${row.original.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        ),
      },
    ],
    [locale],
  )

  const eventRows: EventLedgerRow[] = useMemo(
    () =>
      events.slice(0, 50).map((e) => ({
        id: String(e.publicId ?? e.id),
        title: e.name || e.title || "Untitled Event",
        category: e.eventType || "GENERAL",
        date: (e.startAt ?? e.createdAt ?? "").slice(0, 10) || "—",
        capacity: Number(e.capacity ?? e.maxCapacity) || 0,
        price: Number(e.price) || 0,
        currency: e.currency ?? "USD",
      })),
    [events],
  )

  const eventColumns: EnterpriseColumnDef<EventLedgerRow>[] = useMemo(
    () => [
      {
        accessorKey: "title",
        header: locale === "fr" ? "Événement" : "Title",
        cell: ({ row }) => (
          <span className="font-medium text-foreground">{row.original.title}</span>
        ),
      },
      {
        accessorKey: "category",
        header: locale === "fr" ? "Catégorie" : "Category",
        cell: ({ row }) => (
          <span
            className={`${getEventCategoryBadgeClass(row.original.category)} inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide`}
          >
            {row.original.category.replace(/_/g, " ")}
          </span>
        ),
      },
      {
        accessorKey: "date",
        header: locale === "fr" ? "Date" : "Date",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {row.original.date}
          </span>
        ),
      },
      {
        accessorKey: "capacity",
        header: locale === "fr" ? "Capacité" : "Capacity",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-foreground tabular-nums">
            {row.original.capacity}
          </span>
        ),
      },
      {
        accessorKey: "price",
        header: locale === "fr" ? "Prix" : "Price",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
            ${row.original.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        ),
      },
    ],
    [locale],
  )

  if (error) {
    return (
      <div
        role="alert"
        className="ds-3d-card flex flex-col items-center justify-center gap-3 rounded-[20px] p-10 text-center"
      >
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-500">
          <AlertCircle className="h-5 w-5" />
        </span>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">
            {locale === "fr" ? "Erreur de chargement du serveur" : "Backend Data Unavailable"}
          </p>
          <p className="max-w-md text-xs text-muted-foreground">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => void fetchDashboardData()}
          className="ds-3d-copper-btn mt-1 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {locale === "fr" ? "Réessayer" : "Retry"}
        </button>
      </div>
    )
  }

  if (allowEvents && !allowReservations) {
    return (
      <div className="space-y-6">
        <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <BentoKpiCard
            label={locale === "fr" ? "ÉVÉNEMENTS ACTIFS" : "HOSTED EVENTS"}
            value={events.length}
            subtitle={
              events.length > 0
                ? `${metrics.eventTypeCount} ${locale === "fr" ? "catégories" : "categories"}`
                : locale === "fr"
                  ? "Aucun événement planifié"
                  : "No events scheduled yet"
            }
            accent="copper"
            loading={loading}
            icon={<Sparkles className="h-4 w-4" />}
            onClick={() => router.push("/admin/events")}
          />
          <BentoKpiCard
            label={locale === "fr" ? "REVENUS ÉVÉNEMENTS" : "EVENT REVENUE"}
            value={`$${metrics.eventRevenue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            subtitle={
              events.length > 0
                ? `Avg $${(metrics.eventRevenue / events.length).toFixed(0)} / event`
                : locale === "fr"
                  ? "Aucun tarif actif"
                  : "No active pricing"
            }
            accent="emerald"
            loading={loading}
            icon={<DollarSign className="h-4 w-4" />}
            onClick={() => router.push("/admin/events")}
          />
          <BentoKpiCard
            label={locale === "fr" ? "CAPACITÉ TOTALE" : "TOTAL CAPACITY"}
            value={metrics.totalEventCapacity}
            subtitle={locale === "fr" ? "Places cumulées" : "Combined guest seats"}
            accent="default"
            loading={loading}
            icon={<Users className="h-4 w-4" />}
            onClick={() => router.push("/admin/events")}
          />
          <BentoKpiCard
            label={locale === "fr" ? "CATÉGORIES" : "EVENT CATEGORIES"}
            value={metrics.eventTypeCount}
            delta={failedSourcesCount === 0 ? "NOMINAL" : `${failedSourcesCount} partial`}
            deltaDirection={failedSourcesCount === 0 ? "neutral" : "down"}
            subtitle={locale === "fr" ? "Types de programmation" : "Active event formats"}
            accent={failedSourcesCount === 0 ? "emerald" : "amber"}
            loading={loading}
            icon={<CalendarDays className="h-4 w-4" />}
            onClick={() => router.push("/admin/events")}
          />
        </div>

        <div className="ds-fade-up space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
              {locale === "fr" ? "PROGRAMMATION DES ÉVÉNEMENTS" : "LIVE EVENTS SCHEDULE"}
            </h2>
            <button
              type="button"
              onClick={() => router.push("/admin/events")}
              className="ds-3d-copper-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {locale === "fr" ? "Gérer les événements" : "Manage Events"}
            </button>
          </div>

          <EnterpriseDataTable
            columns={eventColumns}
            data={eventRows}
            loading={loading}
            pageSize={6}
            searchPlaceholder={
              locale === "fr" ? "Rechercher événement, catégorie..." : "Search title, category..."
            }
            emptyTitle={locale === "fr" ? "Aucun événement trouvé" : "No events found"}
            emptyDescription={
              locale === "fr"
                ? "Les événements programmés pour cet établissement apparaîtront ici."
                : "Events scheduled for this property will appear here."
            }
          />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Row 1: 4 Tactile 3D Bento KPI Cards (100% real backend aggregates) */}
      <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BentoKpiCard
          label={locale === "fr" ? "REVENUS CONFIRMÉS" : "CONFIRMED REVENUE"}
          value={`$${metrics.totalRevenue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          subtitle={
            allowEvents && events.length > 0 && allowReservations
              ? locale === "fr"
                ? `Chambres $${metrics.roomRevenue.toFixed(0)} · Événements chaîne $${metrics.eventRevenue.toFixed(0)}`
                : `Rooms $${metrics.roomRevenue.toFixed(0)} · Chain events $${metrics.eventRevenue.toFixed(0)}`
              : metrics.adr > 0
                ? `Avg $${metrics.adr.toFixed(0)} / stay`
                : locale === "fr"
                  ? "Aucune réservation confirmée"
                  : "No confirmed stays yet"
          }
          accent="copper"
          loading={loading}
          sparkline={metrics.sparkline}
          icon={<DollarSign className="h-4 w-4" />}
          onClick={() => router.push("/admin/analytics")}
        />

        <BentoKpiCard
          label={locale === "fr" ? "TAUX D'OCCUPATION" : "OCCUPANCY RATE"}
          value={`${metrics.occupancyRate.toFixed(1)}%`}
          subtitle={`${metrics.occupiedRooms} / ${metrics.totalRooms} ${locale === "fr" ? "chambres" : "suites"}`}
          accent="emerald"
          loading={loading}
          icon={<Building2 className="h-4 w-4" />}
          onClick={() => router.push("/admin/rooms")}
        />

        {allowUsers ? (
          <BentoKpiCard
            label={locale === "fr" ? "UTILISATEURS & STAFF" : "ACCOUNTS & STAFF"}
            value={metrics.totalUsers}
            subtitle={`${metrics.clientCount} clients · ${metrics.staffCount} staff (${locale === "fr" ? "chaîne" : "chain-wide"})`}
            accent="default"
            loading={loading}
            icon={<Users className="h-4 w-4" />}
            onClick={() => router.push("/admin/users")}
          />
        ) : (
          <BentoKpiCard
            label={locale === "fr" ? "SÉJOURS CONFIRMÉS" : "CONFIRMED STAYS"}
            value={metrics.confirmedCount}
            subtitle={`ADR $${metrics.adr.toFixed(0)}`}
            accent="default"
            loading={loading}
            icon={<BedDouble className="h-4 w-4" />}
            onClick={() => router.push("/admin/reservations")}
          />
        )}

        <BentoKpiCard
          label={locale === "fr" ? "RÉSERVATIONS (7J)" : "RECENT BOOKINGS (7D)"}
          value={metrics.recentBookings}
          delta={failedSourcesCount === 0 ? "NOMINAL" : `${failedSourcesCount} partial`}
          deltaDirection={failedSourcesCount === 0 ? "neutral" : "down"}
          subtitle={
            allowFeedback
              ? `${scopedPendingFeedbackCount} ${locale === "fr" ? "avis en attente" : "pending reviews"}`
              : `${metrics.totalRooms} ${locale === "fr" ? "chambres suivies" : "tracked suites"}`
          }
          accent={failedSourcesCount === 0 ? "emerald" : "amber"}
          loading={loading}
          icon={<CalendarDays className="h-4 w-4" />}
          onClick={() => router.push("/admin/reservations")}
        />
      </div>

      {/* Row 2: Live Revenue & Yield Trajectory Chart (7 cols) + Live Floor Room Matrix (5 cols) */}
      <div className="ds-fade-up grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="ds-3d-card relative overflow-hidden rounded-[20px] p-5 xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                {locale === "fr" ? "TRAJECTOIRE REVENUS CONFIRMÉS" : "CONFIRMED REVENUE TRAJECTORY"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {locale === "fr"
                  ? "Calculé en direct depuis les réservations PostgreSQL"
                  : "Computed live from confirmed PostgreSQL reservations"}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="h-[230px] w-full animate-pulse rounded-xl bg-muted/60" />
          ) : metrics.revenueSeries.length === 0 ? (
            <div className="flex h-[230px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/20 text-center px-4">
              <Inbox className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">
                {locale === "fr"
                  ? "Aucune donnée de revenus pour cet établissement"
                  : "No confirmed reservation revenue yet for this property"}
              </p>
              <p className="max-w-sm text-xs text-muted-foreground">
                {locale === "fr"
                  ? "La courbe s'affichera automatiquement dès qu'une réservation confirmée sera enregistrée."
                  : "The trajectory curve populates automatically as soon as confirmed bookings exist in PostgreSQL."}
              </p>
            </div>
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={metrics.revenueSeries}
                  margin={{ top: 10, right: 12, left: -10, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="adminCopperFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E08E45" stopOpacity={0.34} />
                      <stop offset="100%" stopColor="#E08E45" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="currentColor"
                    className="text-border/70"
                  />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }}
                    className="text-muted-foreground"
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `$${v}`}
                    tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }}
                    className="text-muted-foreground"
                  />
                  <Tooltip
                    formatter={(val) => [
                      `$${Number(val ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
                      "Revenue",
                    ]}
                    contentStyle={{
                      backgroundColor: resolvedTheme === "dark" ? "#141822" : "#FFFFFF",
                      borderColor: resolvedTheme === "dark" ? "rgba(224,142,69,0.45)" : "#DDE1EA",
                      borderRadius: "12px",
                      fontSize: "12px",
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#E08E45"
                    strokeWidth={2.5}
                    fill="url(#adminCopperFill)"
                    activeDot={{ r: 5, fill: "#E08E45", stroke: "#FFF7ED", strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Live Floor-by-Floor Room Status Grid */}
        {loading ? (
          <div className="ds-3d-card h-[312px] animate-pulse rounded-[20px] p-5 xl:col-span-5" />
        ) : floorTiles.length === 0 ? (
          <div className="ds-3d-card flex flex-col items-center justify-center gap-2 rounded-[20px] p-8 text-center xl:col-span-5">
            <BedDouble className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">
              {locale === "fr" ? "Aucune chambre configurée" : "No suites found for this property"}
            </p>
            <p className="text-xs text-muted-foreground">
              {locale === "fr"
                ? "Ajoutez des chambres dans l'onglet Chambres pour activer la matrice."
                : "Add rooms under Rooms Management to populate the live floor matrix."}
            </p>
          </div>
        ) : (
          <FloorRoomGrid
            className="xl:col-span-5"
            title={locale === "fr" ? "MATRICE DES CHAMBRES" : "LIVE FLOOR ROOM MATRIX"}
            rooms={floorTiles}
            onSelectRoom={(room) =>
              toast.info(`Room #${room.roomNumber} (${room.floor})`, {
                description: `${room.suiteType ?? "Suite"} · Status: ${room.status}`,
              })
            }
          />
        )}
      </div>

      {/* Row 3: Live Reservations Ledger (TanStack Table v9) */}
      <div className="ds-fade-up space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
            {locale === "fr"
              ? "REGISTRE DES RÉSERVATIONS EN DIRECT"
              : "LIVE RESERVATIONS LEDGER"}
          </h2>
        </div>

        <EnterpriseDataTable
          columns={ledgerColumns}
          data={ledgerRows}
          loading={loading}
          pageSize={6}
          searchPlaceholder={
            locale === "fr" ? "Rechercher client, chambre, statut..." : "Search guest, room, status..."
          }
          emptyTitle={
            locale === "fr" ? "Aucune réservation enregistrée" : "No reservations found"
          }
          emptyDescription={
            locale === "fr"
              ? "Les réservations créées sur cet établissement apparaîtront ici en temps réel."
              : "Bookings created for this property will appear here in real time."
          }
        />
      </div>
    </div>
  )
}
