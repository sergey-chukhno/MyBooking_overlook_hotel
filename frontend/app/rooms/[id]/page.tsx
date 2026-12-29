"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import {
  ArrowLeft,
  BedDouble,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  DoorOpen,
  Gift,
  Layers,
  Lock,
  Maximize2,
  Users,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { GuestPortalShell, StatusBadge } from "@/components/ds"
import { SuiteBookingSheet } from "@/components/guest/suite-booking-sheet"
import { useAuth } from "@/components/auth-provider"
import {
  API_ENDPOINTS,
  apiClient,
  loyaltyApi,
  reservationApi,
  roomMerchandisingApi,
  type LoyaltyAccount,
  type Room,
  type RoomConnection,
  type VirtualSuiteSummary,
} from "@/lib/api"
import { getSuiteImage } from "@/lib/hotel-media"
import { CONNECTION_TYPE_LABELS, RoomAttributeIcon } from "@/lib/room-attribute-icons"

const MAX_REDEEM_POINTS_PER_TX = 10_000
const POINT_DOLLAR_VALUE = 0.01 // Matches LoyaltyService.calculatePointsDiscountAmount

function formatMoney(amount: number, currency?: string): string {
  const code = currency || "USD"
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${code}`
  }
}

function formatShortDate(iso: string): string {
  if (!iso) return ""
  const parsed = new Date(`${iso}T00:00:00`)
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

function RoomDetailsContent() {
  const params = useParams<{ id: string }>()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { isAuthenticated } = useAuth()
  const roomPublicId = params?.id ?? ""

  const [room, setRoom] = useState<Room | null>(null)
  const [connections, setConnections] = useState<RoomConnection[]>([])
  const [virtualSuites, setVirtualSuites] = useState<VirtualSuiteSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const todayIso = useMemo(() => new Date().toISOString().split("T")[0], [])
  const [checkIn, setCheckIn] = useState(() => searchParams.get("checkIn") ?? "")
  const [checkOut, setCheckOut] = useState(() => searchParams.get("checkOut") ?? "")
  const [guests, setGuests] = useState(() => Number(searchParams.get("guests")) || 1)
  const [pointsToUse, setPointsToUse] = useState(0)
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccount | null>(null)
  const [availability, setAvailability] = useState<{
    checked: boolean
    available: boolean
    checking: boolean
  }>({ checked: false, available: true, checking: false })
  const [submitting, setSubmitting] = useState(false)
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false)

  const hasValidDateRange = Boolean(checkIn && checkOut && checkOut > checkIn)

  useEffect(() => {
    let active = true
    if (!roomPublicId) return
    setLoading(true)
    setError(null)
    Promise.all([
      apiClient.get<Room>(API_ENDPOINTS.ROOMS.GET(roomPublicId)),
      roomMerchandisingApi.getRoomConnections(roomPublicId).catch(() => [] as RoomConnection[]),
      roomMerchandisingApi.getRoomVirtualSuites(roomPublicId).catch(() => [] as VirtualSuiteSummary[]),
    ])
      .then(([data, conns, suites]) => {
        if (active) {
          setRoom(data)
          setConnections(Array.isArray(conns) ? conns : [])
          setVirtualSuites(Array.isArray(suites) ? suites.filter((s) => s.active) : [])
          setGuests((prev) => Math.min(Math.max(prev, 1), data.capacity))
        }
      })
      .catch(() => {
        if (active) {
          setRoom(null)
          setConnections([])
          setVirtualSuites([])
          setError("This suite could not be found or is no longer available.")
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [roomPublicId])

  useEffect(() => {
    let active = true
    if (!isAuthenticated) return
    loyaltyApi
      .getAccount()
      .then((account) => {
        if (active) setLoyaltyAccount(account)
      })
      .catch(() => {
        if (active) setLoyaltyAccount(null)
      })
    return () => {
      active = false
    }
  }, [isAuthenticated])

  // Check live availability strictly when the user has selected a valid date range
  useEffect(() => {
    let active = true
    if (!room || !hasValidDateRange) {
      setAvailability({ checked: false, available: true, checking: false })
      return
    }
    setAvailability((prev) => ({ ...prev, checking: true }))
    apiClient
      .get<{ available?: boolean }>(
        `${API_ENDPOINTS.ROOMS.AVAILABILITY(room.publicId)}?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}`,
      )
      .then((res) => {
        if (active) {
          setAvailability({
            checked: true,
            available: res.available !== false,
            checking: false,
          })
        }
      })
      .catch(() => {
        if (active) {
          setAvailability({ checked: false, available: true, checking: false })
        }
      })
    return () => {
      active = false
    }
  }, [room, checkIn, checkOut, hasValidDateRange])

  const pricing = useMemo(() => {
    if (!room || !hasValidDateRange) {
      return { nights: 0, subtotal: 0, discount: 0, total: 0, maxPoints: 0 }
    }
    const start = new Date(`${checkIn}T00:00:00`)
    const end = new Date(`${checkOut}T00:00:00`)
    const nights = Math.max(0, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)))
    const subtotal = nights * room.price
    const maxPoints = loyaltyAccount
      ? Math.min(
          Math.max(0, loyaltyAccount.balance),
          MAX_REDEEM_POINTS_PER_TX,
          Math.floor(subtotal / POINT_DOLLAR_VALUE),
        )
      : 0
    const clampedPoints = Math.min(Math.max(0, pointsToUse), maxPoints)
    const discount = clampedPoints * POINT_DOLLAR_VALUE
    return {
      nights,
      subtotal,
      discount,
      total: Math.max(0, subtotal - discount),
      maxPoints,
    }
  }, [room, checkIn, checkOut, hasValidDateRange, loyaltyAccount, pointsToUse])

  const returnToPath = useMemo(() => {
    if (!room) return "/rooms"
    const qs = new URLSearchParams()
    if (hasValidDateRange) {
      qs.set("checkIn", checkIn)
      qs.set("checkOut", checkOut)
    }
    if (guests > 1) qs.set("guests", String(guests))
    const query = qs.toString()
    return query ? `/rooms/${room.publicId}?${query}` : `/rooms/${room.publicId}`
  }, [room, hasValidDateRange, checkIn, checkOut, guests])

  const handleDesktopReserve = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!room || !isAuthenticated || submitting) return
    if (!hasValidDateRange || pricing.nights < 1) {
      toast.error("Please select valid check-in and check-out dates.")
      return
    }
    if (!availability.available) {
      toast.error("Selected dates are not available for this suite.")
      return
    }
    setSubmitting(true)
    try {
      await reservationApi.createReservation({
        roomPublicId: room.publicId,
        checkIn,
        checkOut,
        numberOfGuests: guests,
        pointsUsed: Math.min(Math.max(0, pointsToUse), pricing.maxPoints),
        currency: room.currency || "USD",
      })
      toast.success(`Suite ${room.number} reserved successfully.`)
      router.push("/my-reservations")
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to complete reservation."
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  const suiteTitle = room
    ? room.roomType === "DELUXE" || room.roomType === "FAMILY"
      ? `Suite ${room.number} · ${room.roomType}`
      : `Room ${room.number} · ${room.roomType}`
    : ""

  const equipmentList = useMemo(() => {
    if (!room?.equipment) return []
    return room.equipment
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  }, [room])

  const dateRangeLabel = hasValidDateRange
    ? `${formatShortDate(checkIn)} – ${formatShortDate(checkOut)}`
    : ""

  const isUnavailableForDates =
    hasValidDateRange && availability.checked && !availability.checking && !availability.available

  const alternativeSuitesHref = hasValidDateRange
    ? `/rooms?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}${guests > 1 ? `&guests=${guests}` : ""}`
    : "/rooms"

  return (
    <GuestPortalShell>
      <div className="space-y-6 pb-24 lg:pb-0">
        <Button asChild variant="ghost" size="sm" className="rounded-xl -ml-2">
          <Link href="/rooms">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Suites
          </Link>
        </Button>

        {loading && (
          <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-8">
            <div className="ds-3d-card h-96 rounded-[24px] animate-pulse bg-muted/60" />
            <div className="ds-3d-card h-96 rounded-[24px] animate-pulse bg-muted/60" />
          </div>
        )}

        {!loading && error && (
          <div className="ds-3d-card rounded-[24px] p-12 text-center space-y-4">
            <BedDouble className="h-10 w-10 mx-auto text-muted-foreground" />
            <h1 className="font-display text-2xl font-bold text-foreground">Suite Unavailable</h1>
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button asChild className="rounded-xl ds-3d-copper-btn border-0">
              <Link href="/rooms">Browse Available Suites</Link>
            </Button>
          </div>
        )}

        {!loading && room && (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-8 items-start">
              {/* Left Column — Editorial Photography & Suite Details */}
              <div className="space-y-6">
                <div className="overflow-hidden rounded-[24px] border border-border/80 bg-muted aspect-[16/10] shadow-[0_20px_50px_-24px_rgba(15,23,42,0.28)]">
                  <img
                    src={getSuiteImage(room.roomType)}
                    alt={suiteTitle}
                    fetchPriority="high"
                    width={1200}
                    height={750}
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="ds-3d-card rounded-[24px] p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">
                        {suiteTitle}
                      </h1>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {room.propertyCode && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-foreground">
                            <Building2 className="h-3 w-3 text-[var(--accent-copper)]" />
                            {room.propertyCode}
                            {room.propertyName ? ` · ${room.propertyName}` : ""}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-1">
                          <Users className="h-3.5 w-3.5" />
                          Up to {room.capacity} {room.capacity === 1 ? "Guest" : "Guests"}
                        </span>
                        {(room.building || room.wing || (room.floor !== null && room.floor !== undefined)) && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-1">
                            <Layers className="h-3.5 w-3.5" />
                            {[
                              room.building,
                              room.wing,
                              room.floor !== null && room.floor !== undefined ? `Floor ${room.floor}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
                        {room.areaSqm !== null && room.areaSqm !== undefined && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-1 font-mono tabular-nums">
                            <Maximize2 className="h-3 w-3" />
                            {room.areaSqm} m²
                          </span>
                        )}
                        {room.bedConfiguration && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-1">
                            <BedDouble className="h-3.5 w-3.5" />
                            {room.bedConfiguration}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-1 font-mono font-semibold tabular-nums text-foreground">
                          {formatMoney(room.price, room.currency)} / night
                        </span>
                      </div>
                    </div>
                    {room.status === "OUT_OF_SERVICE" ? (
                      <StatusBadge status="OUT_OF_SERVICE" />
                    ) : availability.checked && !availability.checking && hasValidDateRange ? (
                      <span
                        className={`shrink-0 inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${
                          availability.available
                            ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                            : "border-rose-500/30 bg-rose-500/12 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {availability.available
                          ? `Available · ${dateRangeLabel}`
                          : `Unavailable · ${dateRangeLabel}`}
                      </span>
                    ) : null}
                  </div>

                  {room.description && (
                    <>
                      <Separator />
                      <div className="space-y-2">
                        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Suite Overview
                        </h2>
                        <p className="text-sm leading-relaxed text-foreground/90">
                          {room.description}
                        </p>
                      </div>
                    </>
                  )}

                  {((room.attributes && room.attributes.length > 0) || equipmentList.length > 0) && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Suite Features
                        </h2>
                        <div className="flex flex-wrap gap-2">
                          {(room.attributes ?? []).map((attr) => (
                            <span
                              key={attr.code}
                              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-foreground"
                            >
                              <RoomAttributeIcon iconKey={attr.iconKey} className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                              {attr.name}
                              {attr.supplementPrice > 0 && (
                                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                                  +{formatMoney(attr.supplementPrice, attr.currency)}
                                </span>
                              )}
                            </span>
                          ))}
                          {equipmentList.map((item) => (
                            <span
                              key={item}
                              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-foreground"
                            >
                              <Check className="h-3 w-3 text-[var(--accent-copper)]" />
                              {item}
                            </span>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {connections.length > 0 && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Connecting rooms
                        </h2>
                        <div className="divide-y divide-border rounded-2xl border border-border bg-muted/20">
                          {connections.map((conn) => {
                            const connParams = new URLSearchParams()
                            if (hasValidDateRange) {
                              connParams.set("checkIn", checkIn)
                              connParams.set("checkOut", checkOut)
                            }
                            const connHref = connParams.toString()
                              ? `/rooms/${conn.targetRoomPublicId}?${connParams.toString()}`
                              : `/rooms/${conn.targetRoomPublicId}`
                            return (
                              <Link
                                key={conn.targetRoomPublicId}
                                href={connHref}
                                className="flex items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-muted/40 transition-colors"
                              >
                                <span className="flex items-center gap-3 min-w-0">
                                  <DoorOpen className="h-4 w-4 text-[var(--accent-copper)] shrink-0" />
                                  <span className="min-w-0">
                                    <span className="block font-medium text-foreground truncate">
                                      Room {conn.targetRoomNumber} · {conn.targetRoomType}
                                    </span>
                                    <span className="block text-xs text-muted-foreground">
                                      {CONNECTION_TYPE_LABELS[conn.connectionType] ?? conn.connectionType}
                                      {conn.floor !== null && conn.floor !== undefined
                                        ? ` · Floor ${conn.floor}`
                                        : ""}
                                    </span>
                                  </span>
                                </span>
                                <span className="shrink-0 font-mono font-semibold tabular-nums text-foreground">
                                  {formatMoney(conn.price, conn.currency)} / night
                                </span>
                              </Link>
                            )
                          })}
                        </div>
                      </div>
                    </>
                  )}

                  {virtualSuites.length > 0 && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        <div className="space-y-0.5">
                          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Part of combined virtual suites
                          </h2>
                          <p className="text-xs text-muted-foreground">
                            Available as a combined residence through Front Desk.
                          </p>
                        </div>
                        <div className="divide-y divide-border rounded-2xl border border-border bg-muted/20">
                          {virtualSuites.map((suite) => (
                            <div
                              key={suite.publicId}
                              className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-foreground truncate">{suite.name}</p>
                                <p className="text-xs text-muted-foreground">
                                  Up to {suite.capacity} guests
                                </p>
                              </div>
                              <span className="shrink-0 font-mono font-semibold tabular-nums text-foreground">
                                {formatMoney(suite.price, suite.currency)} / night
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Right Column — Desktop Live Reservation Card (Guests & Clients) */}
              <div className="hidden lg:block sticky top-24">
                <div className="ds-3d-card rounded-[24px] p-6 space-y-5">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-display text-xl font-bold text-foreground">
                      Reserve This Suite
                    </h2>
                    <span className="font-mono text-lg font-bold tabular-nums text-foreground">
                      {formatMoney(room.price, room.currency)}
                      <span className="font-sans text-xs font-normal text-muted-foreground"> / night</span>
                    </span>
                  </div>

                  {room.status === "OUT_OF_SERVICE" ? (
                    <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
                      This suite is currently out of service and cannot be booked.
                    </div>
                  ) : (
                    <form onSubmit={handleDesktopReserve} className="space-y-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="detail-checkin" className="text-xs text-muted-foreground flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5" />
                            Check-in
                          </Label>
                          <Input
                            id="detail-checkin"
                            type="date"
                            min={todayIso}
                            value={checkIn}
                            onChange={(e) => setCheckIn(e.target.value)}
                            className="rounded-xl font-mono text-xs"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="detail-checkout" className="text-xs text-muted-foreground flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5" />
                            Check-out
                          </Label>
                          <Input
                            id="detail-checkout"
                            type="date"
                            min={checkIn || todayIso}
                            value={checkOut}
                            onChange={(e) => setCheckOut(e.target.value)}
                            className="rounded-xl font-mono text-xs"
                          />
                        </div>
                      </div>

                      {!hasValidDateRange && (
                        <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                          Select check-in and check-out dates to check live availability and calculate your stay total.
                        </p>
                      )}

                      {hasValidDateRange && availability.checked && !availability.checking && (
                        <div
                          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                            availability.available
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {availability.available ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              <span>Available for {dateRangeLabel}</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="h-3.5 w-3.5 shrink-0" />
                              <span>Unavailable for {dateRangeLabel} — choose other dates</span>
                            </>
                          )}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <Label htmlFor="detail-guests" className="text-xs text-muted-foreground flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          Guests
                        </Label>
                        <Input
                          id="detail-guests"
                          type="number"
                          min={1}
                          max={room.capacity}
                          value={guests}
                          onChange={(e) =>
                            setGuests(Math.min(Math.max(Number(e.target.value) || 1, 1), room.capacity))
                          }
                          className="rounded-xl font-mono tabular-nums"
                        />
                      </div>

                      {isAuthenticated && !isUnavailableForDates && loyaltyAccount && loyaltyAccount.balance > 0 && pricing.maxPoints > 0 && (
                        <div className="space-y-2 rounded-2xl border border-[var(--accent-copper)]/25 bg-[var(--accent-copper)]/5 p-3.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                              <Gift className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                              Redeem Loyalty Points
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[var(--accent-copper)]">
                              {loyaltyAccount.balance.toLocaleString()} pts
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <input
                              type="range"
                              min={0}
                              max={pricing.maxPoints}
                              step={1}
                              value={Math.min(pointsToUse, pricing.maxPoints)}
                              onChange={(e) => setPointsToUse(Number(e.target.value))}
                              aria-label="Redeem loyalty points"
                              className="flex-1 accent-[var(--accent-copper)]"
                            />
                            <span className="w-16 text-right font-mono text-xs font-semibold tabular-nums">
                              {Math.min(pointsToUse, pricing.maxPoints)} pts
                            </span>
                          </div>
                        </div>
                      )}

                      {hasValidDateRange && !isUnavailableForDates && (
                        <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-2 text-sm">
                          <div className="flex justify-between text-muted-foreground">
                            <span>
                              {pricing.nights} {pricing.nights === 1 ? "night" : "nights"} ×{" "}
                              {formatMoney(room.price, room.currency)}
                            </span>
                            <span className="font-mono tabular-nums text-foreground">
                              {formatMoney(pricing.subtotal, room.currency)}
                            </span>
                          </div>
                          {pricing.discount > 0 && (
                            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                              <span>Loyalty discount</span>
                              <span className="font-mono tabular-nums">
                                -{formatMoney(pricing.discount, room.currency)}
                              </span>
                            </div>
                          )}
                          <Separator />
                          <div className="flex justify-between items-baseline">
                            <span className="font-semibold text-foreground">Estimated Total</span>
                            <span className="font-mono text-lg font-bold tabular-nums text-foreground">
                              {formatMoney(pricing.total, room.currency)}
                            </span>
                          </div>
                        </div>
                      )}

                      {isUnavailableForDates ? (
                        <Button asChild variant="outline" className="w-full h-11 rounded-xl font-semibold">
                          <Link href={alternativeSuitesHref}>
                            Browse Available Suites for These Dates
                          </Link>
                        </Button>
                      ) : isAuthenticated ? (
                        <>
                          <Button
                            type="submit"
                            disabled={submitting || !hasValidDateRange || !availability.available}
                            className="w-full h-11 rounded-xl ds-3d-copper-btn border-0 font-semibold"
                          >
                            {submitting ? "Confirming..." : "Confirm Reservation"}
                          </Button>
                          <p className="text-center text-[11px] text-muted-foreground">
                            Instant confirmation · Free cancellation before check-in
                          </p>
                        </>
                      ) : (
                        <div className="space-y-2.5 pt-1">
                          <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                            <Lock className="h-3.5 w-3.5 text-[var(--accent-copper)] shrink-0 mt-0.5" />
                            <span>
                              Sign in with your guest account to complete your reservation and earn or redeem loyalty points.
                            </span>
                          </div>
                          <Button asChild className="w-full h-11 rounded-xl ds-3d-copper-btn border-0 font-semibold">
                            <Link href={`/login?returnTo=${encodeURIComponent(returnToPath)}`}>
                              Sign In to Reserve
                            </Link>
                          </Button>
                          <Button asChild variant="outline" className="w-full rounded-xl">
                            <Link href="/register">Create Account</Link>
                          </Button>
                        </div>
                      )}
                    </form>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile Sticky Booking Bar above Bottom Tabs */}
            {room.status !== "OUT_OF_SERVICE" && (
              <div className="lg:hidden fixed bottom-16 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur-xl px-4 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-mono text-lg font-bold tabular-nums text-foreground">
                      {formatMoney(room.price, room.currency)}
                      <span className="font-sans text-xs font-normal text-muted-foreground"> / night</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {isUnavailableForDates
                        ? "Unavailable for selected dates"
                        : hasValidDateRange
                          ? `${pricing.nights} ${pricing.nights === 1 ? "night" : "nights"} · ${formatMoney(pricing.total, room.currency)}`
                          : "Select dates for availability"}
                    </p>
                  </div>
                  {isUnavailableForDates ? (
                    <Button asChild variant="outline" className="rounded-xl px-5 font-semibold">
                      <Link href={alternativeSuitesHref}>Other Suites</Link>
                    </Button>
                  ) : (
                    <Button
                      onClick={() => setMobileSheetOpen(true)}
                      className="rounded-xl px-6 ds-3d-copper-btn border-0 font-semibold"
                    >
                      Reserve
                    </Button>
                  )}
                </div>
              </div>
            )}

            <SuiteBookingSheet
              open={mobileSheetOpen}
              onOpenChange={setMobileSheetOpen}
              room={room}
              initialCheckIn={checkIn || undefined}
              initialCheckOut={checkOut || undefined}
              initialGuests={guests}
            />
          </>
        )}
      </div>
    </GuestPortalShell>
  )
}

export default function RoomDetailsPage() {
  return (
    <Suspense
      fallback={
        <GuestPortalShell>
          <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-8">
            <div className="ds-3d-card h-96 rounded-[24px] animate-pulse bg-muted/60" />
            <div className="ds-3d-card h-96 rounded-[24px] animate-pulse bg-muted/60" />
          </div>
        </GuestPortalShell>
      }
    >
      <RoomDetailsContent />
    </Suspense>
  )
}
