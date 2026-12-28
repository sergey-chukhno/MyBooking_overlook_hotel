"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  AlertCircle,
  BarChart3,
  Download,
  Inbox,
  Layers,
  PieChart as PieChartIcon,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingUp,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import {
  BentoKpiCard,
  DS_CHART_PALETTE,
  DsChartTooltip,
  DsDonutLegend,
  getSemanticChartColor,
} from "@/components/ds"
import {
  dashboardBffApi,
  type Event,
  type Feedback,
  type LoyaltyAccount,
  type Reservation,
  type Room,
} from "@/lib/api"
import {
  canViewEvents,
  canViewFeedback,
  canViewLoyalty,
  canViewReservations,
  canViewRooms,
} from "@/lib/rbac"

type ChartMetric = "revenue" | "bookings" | "adr" | "loyalty"
type ChartGroupBy = "date" | "roomType" | "status" | "eventType"
type ChartVizType = "area" | "bar" | "line" | "pie"
type Timeframe = "7d" | "30d" | "90d" | "all"

interface ChartDatum {
  [key: string]: string | number
  name: string
  value: number
  count: number
}

export function AnalyticsDashboard() {
  const { user, activePropertyPublicId } = useAuth()

  const allowReservations = canViewReservations(user?.role)
  const allowRooms = canViewRooms(user?.role)
  const allowEvents = canViewEvents(user?.role)
  const allowFeedback = canViewFeedback(user?.role)
  const allowLoyalty = canViewLoyalty(user?.role)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [events, setEvents] = useState<Event[]>([])
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([])
  const [loyaltyAccounts, setLoyaltyAccounts] = useState<LoyaltyAccount[]>([])
  const [roomsSectionOk, setRoomsSectionOk] = useState(false)
  const [reservationsSectionOk, setReservationsSectionOk] = useState(false)

  // Interactive Chart Builder Controls
  const [metric, setMetric] = useState<ChartMetric>("revenue")
  const [groupBy, setGroupBy] = useState<ChartGroupBy>("date")
  const [chartType, setChartType] = useState<ChartVizType>("bar")
  const [timeframe, setTimeframe] = useState<Timeframe>("all")

  useEffect(() => {
    if (!allowEvents && groupBy === "eventType") {
      setGroupBy("date")
    }
  }, [allowEvents, groupBy])

  useEffect(() => {
    if (!allowLoyalty && metric === "loyalty") {
      setMetric("revenue")
    }
  }, [allowLoyalty, metric])

  const fetchAnalyticsData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const payload = await dashboardBffApi.getAdminDashboard("analytics")
      const coreSections = [
        payload.sections.reservations,
        payload.sections.rooms,
        payload.sections.events,
        payload.sections.feedback,
        payload.sections.loyaltyAccounts,
      ]
      const attemptedSources = coreSections.filter((s) => s.status !== "skipped").length
      const failures = coreSections.filter((s) => s.status === "error").length

      if (attemptedSources > 0 && failures === attemptedSources) {
        setError("Unable to load analytics datasets from backend.")
        return
      }

      setReservations(payload.data.reservations as unknown as Reservation[])
      setRooms(payload.data.rooms as unknown as Room[])
      setEvents(payload.data.events as unknown as Event[])
      setFeedbacks(payload.data.feedback as unknown as Feedback[])
      setLoyaltyAccounts(payload.data.loyaltyAccounts as unknown as LoyaltyAccount[])
      setRoomsSectionOk(payload.sections.rooms.status === "ok")
      setReservationsSectionOk(payload.sections.reservations.status === "ok")
    } catch {
      setError("Failed to compute analytics studio datasets.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchAnalyticsData()
  }, [fetchAnalyticsData, activePropertyPublicId])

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

  const scopedFeedbacks = useMemo(() => {
    if (!roomsSectionOk || !reservationsSectionOk) return feedbacks
    const resIds = new Set<string>()
    for (const r of scopedReservations) {
      if (r.publicId) resIds.add(r.publicId)
    }
    return feedbacks.filter((f) => Boolean(f.reservationPublicId && resIds.has(f.reservationPublicId)))
  }, [feedbacks, reservationsSectionOk, roomsSectionOk, scopedReservations])

  // Timeframe-filtered reservations
  const filteredReservations = useMemo(() => {
    if (timeframe === "all") return scopedReservations
    const days = timeframe === "7d" ? 7 : timeframe === "30d" ? 30 : 90
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - days)
    return scopedReservations.filter((r) => {
      const ref = r.checkIn || r.createdAt
      return ref ? new Date(ref) >= cutoff : true
    })
  }, [scopedReservations, timeframe])

  // Room lookup by publicId first (avoids cross-property roomNumber collisions), then number fallback
  const { roomTypeByPublicId, roomTypeByNumber } = useMemo(() => {
    const byPublicId = new Map<string, string>()
    const byNumber = new Map<string, string>()
    for (const r of rooms) {
      const roomType = r.roomType || "STANDARD"
      if (r.publicId) {
        byPublicId.set(String(r.publicId), roomType)
      }
      if (r.number !== undefined && r.number !== null) {
        byNumber.set(String(r.number), roomType)
      }
    }
    return { roomTypeByPublicId: byPublicId, roomTypeByNumber: byNumber }
  }, [rooms])

  // Real BI KPIs (strictly zero-guarded, zero NaN, zero hardcoded fake deltas)
  const biMetrics = useMemo(() => {
    const confirmed = filteredReservations.filter((r) => r.status === "CONFIRMED")
    const cancelled = filteredReservations.filter((r) => r.status === "CANCELLED")
    const roomRevenue = confirmed.reduce((sum, r) => sum + (Number(r.totalPrice) || 0), 0)
    const eventRevenue = events.reduce((sum, e) => sum + (Number(e.price) || 0), 0)
    const adr = confirmed.length > 0 ? roomRevenue / confirmed.length : 0
    const revPar = rooms.length > 0 ? roomRevenue / rooms.length : 0
    const cancellationRate =
      filteredReservations.length > 0
        ? (cancelled.length / filteredReservations.length) * 100
        : 0
    const avgEventPrice = events.length > 0 ? eventRevenue / events.length : 0
    const avgRating =
      scopedFeedbacks.length > 0
        ? scopedFeedbacks.reduce((sum, f) => sum + (Number(f.rating) || 0), 0) /
          scopedFeedbacks.length
        : 0
    const activeLoyaltyCount = loyaltyAccounts.filter((a) => (Number(a.balance) || 0) > 0).length

    return {
      roomRevenue,
      eventRevenue,
      adr,
      revPar,
      cancellationRate,
      avgEventPrice,
      avgRating,
      activeLoyaltyCount,
      confirmedCount: confirmed.length,
    }
  }, [events, filteredReservations, loyaltyAccounts, rooms.length, scopedFeedbacks])

  // Dynamically constructed chart dataset based on user's Metric + GroupBy selection
  const constructedSeries: ChartDatum[] = useMemo(() => {
    if (metric === "loyalty") {
      return loyaltyAccounts
        .slice(0, 12)
        .map((acc) => ({
          name: acc.userName || acc.userEmail.split("@")[0] || "Account",
          value: Number(acc.balance) || 0,
          count: 1,
        }))
        .sort((a, b) => b.value - a.value)
    }

    if (groupBy === "eventType") {
      const buckets = new Map<string, { total: number; count: number }>()
      for (const e of events) {
        const key = e.eventType || "GENERAL"
        const prev = buckets.get(key) ?? { total: 0, count: 0 }
        prev.total += Number(e.price) || 0
        prev.count += 1
        buckets.set(key, prev)
      }
      return Array.from(buckets.entries()).map(([name, agg]) => ({
        name,
        value:
          metric === "bookings"
            ? agg.count
            : metric === "adr"
              ? agg.count > 0
                ? Number((agg.total / agg.count).toFixed(2))
                : 0
              : Number(agg.total.toFixed(2)),
        count: agg.count,
      }))
    }

    const buckets = new Map<string, { total: number; count: number }>()
    for (const r of filteredReservations) {
      let key = "Unknown"
      if (groupBy === "date") {
        key = (r.checkIn || r.createdAt || "").slice(0, 10) || "Unscheduled"
      } else if (groupBy === "status") {
        key = r.status || "PENDING"
      } else if (groupBy === "roomType") {
        key =
          r.roomType ||
          (r.roomPublicId ? roomTypeByPublicId.get(String(r.roomPublicId)) : undefined) ||
          (r.roomId ? roomTypeByPublicId.get(String(r.roomId)) : undefined) ||
          roomTypeByNumber.get(String(r.roomNumber ?? "")) ||
          "STANDARD"
      }

      const prev = buckets.get(key) ?? { total: 0, count: 0 }
      const price = r.status === "CANCELLED" && metric === "revenue" ? 0 : Number(r.totalPrice) || 0
      prev.total += price
      prev.count += 1
      buckets.set(key, prev)
    }

    const entries = Array.from(buckets.entries()).map(([name, agg]) => ({
      name,
      value:
        metric === "bookings"
          ? agg.count
          : metric === "adr"
            ? agg.count > 0
              ? Number((agg.total / agg.count).toFixed(2))
              : 0
            : Number(agg.total.toFixed(2)),
      count: agg.count,
    }))

    return groupBy === "date" ? entries.sort((a, b) => a.name.localeCompare(b.name)) : entries
  }, [events, filteredReservations, groupBy, loyaltyAccounts, metric, roomTypeByNumber, roomTypeByPublicId])

  // Secondary BI Charts: Revenue by Suite Category + Status Mix
  const revenueBySuiteCategory = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of filteredReservations.filter((x) => x.status === "CONFIRMED")) {
      const cat =
        r.roomType ||
        (r.roomPublicId ? roomTypeByPublicId.get(String(r.roomPublicId)) : undefined) ||
        (r.roomId ? roomTypeByPublicId.get(String(r.roomId)) : undefined) ||
        roomTypeByNumber.get(String(r.roomNumber ?? "")) ||
        "STANDARD"
      map.set(cat, (map.get(cat) ?? 0) + (Number(r.totalPrice) || 0))
    }
    return Array.from(map.entries()).map(([name, revenue]) => ({
      name,
      revenue: Number(revenue.toFixed(2)),
    }))
  }, [filteredReservations, roomTypeByNumber, roomTypeByPublicId])

  const statusBreakdown = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of filteredReservations) {
      const st = r.status || "PENDING"
      counts.set(st, (counts.get(st) ?? 0) + 1)
    }
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }))
  }, [filteredReservations])

  const handleExportCsv = () => {
    if (constructedSeries.length === 0) {
      toast.info("No data points to export")
      return
    }
    const header = `Dimension (${groupBy}),Metric (${metric}),Records`
    const rows = constructedSeries.map((d) => `"${d.name}",${d.value},${d.count}`)
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `mybooking-analytics-${metric}-by-${groupBy}.csv`
    link.click()
    URL.revokeObjectURL(url)
    toast.success("Analytics CSV exported")
  }

  const formatMetricValue = (v: number) => {
    if (metric === "bookings") return `${v} stays`
    if (metric === "loyalty") return `${v.toLocaleString("en-US")} pts`
    return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  if (error) {
    return (
      <div
        role="alert"
        className="ds-3d-card flex flex-col items-center justify-center gap-3 rounded-[20px] p-10 text-center"
      >
        <AlertCircle className="h-6 w-6 text-rose-500" />
        <p className="text-sm font-semibold text-foreground">{error}</p>
        <button
          type="button"
          onClick={() => void fetchAnalyticsData()}
          className="ds-3d-copper-btn rounded-xl px-4 py-2 text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Row 1: Deep-Dive Yield & BI KPIs (distinct from Command Deck's operational counters) */}
      <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BentoKpiCard
          label="REVPAR (REVENUE / SUITE)"
          value={`$${biMetrics.revPar.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          subtitle={`${rooms.length} active suites`}
          accent="copper"
          loading={loading}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <BentoKpiCard
          label="AVERAGE STAY VALUE (ADR)"
          value={`$${biMetrics.adr.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          subtitle={`${biMetrics.confirmedCount} confirmed bookings`}
          accent="emerald"
          loading={loading}
          icon={<BarChart3 className="h-4 w-4" />}
        />
        <BentoKpiCard
          label="CANCELLATION RATE"
          value={`${biMetrics.cancellationRate.toFixed(1)}%`}
          subtitle={`${filteredReservations.length} total reservations`}
          accent={biMetrics.cancellationRate > 25 ? "rose" : "amber"}
          loading={loading}
          icon={<Layers className="h-4 w-4" />}
        />
        {allowFeedback ? (
          <BentoKpiCard
            label="GUEST SATISFACTION"
            value={biMetrics.avgRating > 0 ? `${biMetrics.avgRating.toFixed(1)} / 5` : "—"}
            subtitle={
              scopedFeedbacks.length > 0
                ? `${scopedFeedbacks.length} verified reviews`
                : "No guest reviews yet"
            }
            accent="default"
            loading={loading}
            icon={<Star className="h-4 w-4" />}
          />
        ) : (
          <BentoKpiCard
            label="TOTAL ROOM REVENUE"
            value={`$${biMetrics.roomRevenue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            subtitle={`${biMetrics.confirmedCount} confirmed stays`}
            accent="copper"
            loading={loading}
            icon={<TrendingUp className="h-4 w-4" />}
          />
        )}
      </div>

      {/* Row 2: Interactive Dynamic Constructable Chart Builder */}
      <div className="ds-3d-card ds-fade-up rounded-[20px] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E08E45]/35 bg-[#E08E45]/12 text-[#E08E45]">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                INTERACTIVE CHART BUILDER
              </h2>
              <p className="text-xs text-muted-foreground">
                Construct live BI visualizations across metrics, dimensions, timeframes, and chart types
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Dynamic Controls Bar */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Metric (Y-Axis)
            </span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as ChartMetric)}
              className="ds-3d-recessed h-9 w-full rounded-xl px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              <option value="revenue">Confirmed Revenue (USD)</option>
              <option value="bookings">Reservation Volume (Count)</option>
              <option value="adr">Average Stay Value (USD)</option>
              {allowLoyalty && <option value="loyalty">Loyalty Points Balance</option>}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Group By (X-Axis)
            </span>
            <select
              value={groupBy}
              disabled={metric === "loyalty"}
              onChange={(e) => setGroupBy(e.target.value as ChartGroupBy)}
              className="ds-3d-recessed h-9 w-full rounded-xl px-3 text-xs font-medium text-foreground disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              <option value="date">Check-In Date</option>
              <option value="roomType">Suite Category</option>
              <option value="status">Reservation Status</option>
              {allowEvents && <option value="eventType">Event Category</option>}
            </select>
          </label>

          <div className="space-y-1">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Chart Type
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-muted/40 p-1">
              {(["bar", "area", "line", "pie"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setChartType(type)}
                  className={`rounded-lg py-1 font-mono text-[11px] font-medium uppercase transition-all ${
                    chartType === type
                      ? "bg-[#E08E45] text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Timeframe
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-muted/40 p-1">
              {(["7d", "30d", "90d", "all"] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`rounded-lg py-1 font-mono text-[11px] font-medium uppercase transition-all ${
                    timeframe === tf
                      ? "bg-[#E08E45] text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Rendered Dynamic Chart */}
        {loading ? (
          <div className="h-[290px] w-full animate-pulse rounded-xl bg-muted/60" />
        ) : constructedSeries.length === 0 ? (
          <div className="flex h-[290px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 text-center px-4">
            <Inbox className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">
              No records match this Metric + Dimension combination
            </p>
            <p className="text-xs text-muted-foreground">
              Try switching Timeframe to All or selecting another dimension.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartType === "bar" ? (
                  <BarChart data={constructedSeries} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/70" />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                    <YAxis tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                    <Tooltip
                      cursor={false}
                      content={<DsChartTooltip valueFormatter={(v) => formatMetricValue(v)} hideZero />}
                    />
                    <Bar
                      dataKey="value"
                      maxBarSize={40}
                      radius={[8, 8, 0, 0]}
                      activeBar={{ fillOpacity: 1, stroke: "#FFF7ED", strokeWidth: 1 }}
                    >
                      {constructedSeries.map((entry, idx) => (
                        <Cell key={entry.name} fill={getSemanticChartColor(entry.name, idx)} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : chartType === "area" ? (
                  <AreaChart data={constructedSeries} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                    <defs>
                      <linearGradient id="builderCopperFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#E08E45" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#E08E45" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/70" />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                    <YAxis tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                    <Tooltip content={<DsChartTooltip valueFormatter={(v) => formatMetricValue(v)} />} />
                    <Area type="monotone" dataKey="value" stroke="#E08E45" strokeWidth={2.5} fill="url(#builderCopperFill)" />
                  </AreaChart>
                ) : chartType === "line" ? (
                  <LineChart data={constructedSeries} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/70" />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                    <YAxis tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                    <Tooltip content={<DsChartTooltip valueFormatter={(v) => formatMetricValue(v)} />} />
                    <Line type="monotone" dataKey="value" stroke="#E08E45" strokeWidth={2.5} dot={{ r: 4, fill: "#E08E45" }} />
                  </LineChart>
                ) : (
                  <PieChart>
                    <Pie
                      data={constructedSeries}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={108}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {constructedSeries.map((entry, idx) => (
                        <Cell key={entry.name} fill={getSemanticChartColor(entry.name, idx)} />
                      ))}
                    </Pie>
                    <Tooltip content={<DsChartTooltip valueFormatter={(v) => formatMetricValue(v)} />} />
                  </PieChart>
                )}
              </ResponsiveContainer>
            </div>
            {chartType === "pie" && (
              <DsDonutLegend
                items={constructedSeries.map((e, idx) => ({
                  name: e.name,
                  value: e.value,
                  color: getSemanticChartColor(e.name, idx),
                }))}
              />
            )}
          </div>
        )}
      </div>

      {/* Row 3: Secondary BI Breakdowns (Suite Category Revenue + Status Mix + Events Summary) */}
      <div className="ds-fade-up grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="ds-3d-card rounded-[20px] p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
              REVENUE BY SUITE CATEGORY
            </h3>
            <BarChart3 className="h-4 w-4 text-[#E08E45]" />
          </div>
          {revenueBySuiteCategory.length === 0 ? (
            <p className="py-12 text-center text-xs text-muted-foreground">
              No confirmed suite revenue recorded yet.
            </p>
          ) : (
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueBySuiteCategory} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={75} tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                  <Tooltip
                    cursor={false}
                    content={<DsChartTooltip valueFormatter={(v) => `$${v.toLocaleString("en-US")}`} hideZero />}
                  />
                  <Bar
                    dataKey="revenue"
                    barSize={24}
                    radius={[0, 8, 8, 0]}
                    activeBar={{ fillOpacity: 1, stroke: "#ECFDF5", strokeWidth: 1 }}
                  >
                    {revenueBySuiteCategory.map((entry, idx) => (
                      <Cell key={entry.name} fill={DS_CHART_PALETTE[idx % DS_CHART_PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="ds-3d-card rounded-[20px] p-5 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
              BOOKING STATUS MIX
            </h3>
            <PieChartIcon className="h-4 w-4 text-[#E08E45]" />
          </div>
          {statusBreakdown.length === 0 ? (
            <p className="py-12 text-center text-xs text-muted-foreground">
              No reservations recorded yet.
            </p>
          ) : (
            <div>
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={46}
                      outerRadius={74}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {statusBreakdown.map((entry, idx) => (
                        <Cell key={entry.name} fill={getSemanticChartColor(entry.name, idx)} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={
                        <DsChartTooltip
                          valueFormatter={(v) => `${v} ${v === 1 ? "booking" : "bookings"}`}
                        />
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <DsDonutLegend
                items={statusBreakdown.map((e, i) => ({
                  name: e.name,
                  value: e.value,
                  color: getSemanticChartColor(e.name, i),
                }))}
              />
            </div>
          )}
        </div>

        <div className="ds-3d-card flex flex-col justify-between rounded-[20px] p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
              {allowEvents && allowLoyalty
                ? "EVENTS & LOYALTY"
                : allowEvents && !allowLoyalty
                  ? "EVENTS & YIELD"
                  : !allowEvents && allowLoyalty
                    ? "YIELD & LOYALTY"
                    : "YIELD SUMMARY"}
            </h3>
            <Sparkles className="h-4 w-4 text-[#E08E45]" />
          </div>
          <div className="mt-4 space-y-3">
            {allowEvents ? (
              <div className="rounded-xl border border-border/70 bg-muted/35 p-3">
                <p className="font-mono text-[10px] uppercase text-muted-foreground">Hosted Events</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums">{events.length}</p>
                <p className="text-[11px] text-muted-foreground">
                  Avg ${biMetrics.avgEventPrice.toFixed(2)} / event
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-border/70 bg-muted/35 p-3">
                <p className="font-mono text-[10px] uppercase text-muted-foreground">Room Revenue</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums">
                  ${biMetrics.roomRevenue.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  ADR ${biMetrics.adr.toFixed(2)} / stay
                </p>
              </div>
            )}
            {allowLoyalty ? (
              <div className="rounded-xl border border-border/70 bg-muted/35 p-3">
                <p className="font-mono text-[10px] uppercase text-muted-foreground">Active Loyalty</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums">
                  {biMetrics.activeLoyaltyCount}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  of {loyaltyAccounts.length} total accounts
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-border/70 bg-muted/35 p-3">
                <p className="font-mono text-[10px] uppercase text-muted-foreground">Confirmed Stays</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums">
                  {biMetrics.confirmedCount}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {allowEvents
                    ? `Room Rev $${biMetrics.roomRevenue.toFixed(0)}`
                    : `${rooms.length} active suites`}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
