"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  CalendarDays,
  CheckCircle2,
  Gift,
  Lock,
  Users,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { useIsMobile } from "@/components/ui/use-mobile"
import { useAuth } from "@/components/auth-provider"
import {
  loyaltyApi,
  reservationApi,
  type LoyaltyAccount,
  type Room,
} from "@/lib/api"
import { resolvePrimaryRoomImage } from "@/lib/hotel-media"

const MAX_REDEEM_POINTS_PER_TX = 10_000
const POINT_DOLLAR_VALUE = 0.01 // Matches LoyaltyService.calculatePointsDiscountAmount

function addDaysIso(baseDate: string, days: number): string {
  const date = new Date(baseDate)
  date.setDate(date.getDate() + days)
  return date.toISOString().split("T")[0]
}

function defaultCheckIn(): string {
  return addDaysIso(new Date().toISOString().split("T")[0], 1)
}

function defaultCheckOut(): string {
  return addDaysIso(new Date().toISOString().split("T")[0], 3)
}

function formatMoney(amount: number, currency: string): string {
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

export interface SuiteBookingSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  room: Room
  initialCheckIn?: string
  initialCheckOut?: string
  initialGuests?: number
  onBookingSuccess?: () => void
}

export function SuiteBookingSheet({
  open,
  onOpenChange,
  room,
  initialCheckIn,
  initialCheckOut,
  initialGuests,
  onBookingSuccess,
}: SuiteBookingSheetProps) {
  const isMobile = useIsMobile()
  const router = useRouter()
  const { isAuthenticated } = useAuth()

  const [checkIn, setCheckIn] = useState(initialCheckIn || defaultCheckIn())
  const [checkOut, setCheckOut] = useState(initialCheckOut || defaultCheckOut())
  const [guests, setGuests] = useState(
    Math.min(Math.max(initialGuests || 1, 1), room.capacity),
  )
  const [pointsToUse, setPointsToUse] = useState(0)
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccount | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmedId, setConfirmedId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setCheckIn(initialCheckIn || defaultCheckIn())
    setCheckOut(initialCheckOut || defaultCheckOut())
    setGuests(Math.min(Math.max(initialGuests || 1, 1), room.capacity))
    setPointsToUse(0)
    setConfirmedId(null)
  }, [open, initialCheckIn, initialCheckOut, initialGuests, room.capacity])

  useEffect(() => {
    let active = true
    if (!open || !isAuthenticated) return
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
  }, [open, isAuthenticated])

  const pricing = useMemo(() => {
    if (!checkIn || !checkOut) {
      return { nights: 0, subtotal: 0, discount: 0, total: 0, maxPoints: 0 }
    }
    const start = new Date(`${checkIn}T00:00:00`)
    const end = new Date(`${checkOut}T00:00:00`)
    const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
    const nights = Math.max(0, diffDays)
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
    const total = Math.max(0, subtotal - discount)
    return { nights, subtotal, discount, total, maxPoints }
  }, [checkIn, checkOut, room.price, loyaltyAccount, pointsToUse])

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isAuthenticated || submitting) return
    if (pricing.nights < 1) {
      toast.error("Check-out date must be after check-in date.")
      return
    }
    if (guests < 1 || guests > room.capacity) {
      toast.error(`This suite accommodates 1 to ${room.capacity} guest(s).`)
      return
    }

    setSubmitting(true)
    try {
      const clampedPoints = Math.min(Math.max(0, pointsToUse), pricing.maxPoints)
      const created = await reservationApi.createReservation({
        roomPublicId: room.publicId,
        checkIn,
        checkOut,
        numberOfGuests: guests,
        pointsUsed: clampedPoints,
        currency: room.currency || "USD",
      })
      setConfirmedId(created.publicId)
      toast.success(`Suite ${room.number} reserved successfully.`)
      onBookingSuccess?.()
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to complete reservation."
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  const returnHref = `/rooms/${room.publicId}`
  const suiteLabel =
    room.roomType === "DELUXE" || room.roomType === "FAMILY"
      ? `Suite ${room.number} · ${room.roomType}`
      : `Room ${room.number} · ${room.roomType}`

  const body = confirmedId ? (
    <div className="space-y-5 py-2 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h3 className="font-display text-xl font-bold text-foreground">
          Reservation Confirmed
        </h3>
        <p className="text-sm text-muted-foreground">
          {suiteLabel} · {checkIn} to {checkOut} ({guests} {guests === 1 ? "guest" : "guests"})
        </p>
        <p className="font-mono text-xs text-muted-foreground tabular-nums">
          Ref: {confirmedId.slice(0, 8).toUpperCase()}
        </p>
      </div>
      <div className="flex flex-col sm:flex-row gap-2.5">
        <Button
          variant="outline"
          className="flex-1 rounded-xl"
          onClick={() => onOpenChange(false)}
        >
          Keep Browsing
        </Button>
        <Button
          className="flex-1 rounded-xl ds-3d-copper-btn border-0"
          onClick={() => {
            onOpenChange(false)
            router.push("/my-reservations")
          }}
        >
          View My Stays
        </Button>
      </div>
    </div>
  ) : !isAuthenticated ? (
    <div className="space-y-5 py-2">
      <div className="overflow-hidden rounded-2xl border border-border">
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
          <img
            src={resolvePrimaryRoomImage(room)}
            alt={suiteLabel}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="flex items-center justify-between p-4 bg-card">
          <div>
            <p className="font-display text-base font-bold text-foreground">{suiteLabel}</p>
            <p className="text-xs text-muted-foreground">Up to {room.capacity} guests</p>
          </div>
          <p className="font-mono text-base font-bold tabular-nums text-foreground">
            {formatMoney(room.price, room.currency)}
            <span className="font-sans text-xs font-normal text-muted-foreground"> / night</span>
          </p>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-border bg-muted/50 p-4 text-sm">
        <Lock className="h-4 w-4 text-[var(--accent-copper)] shrink-0 mt-0.5" />
        <p className="text-muted-foreground">
          Sign in with your Overlook guest account to complete your reservation and earn or redeem loyalty points.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <Button asChild className="flex-1 rounded-xl ds-3d-copper-btn border-0">
          <Link href={`/login?returnTo=${encodeURIComponent(returnHref)}`}>
            Sign In to Reserve
          </Link>
        </Button>
        <Button asChild variant="outline" className="flex-1 rounded-xl">
          <Link href="/register">Create Account</Link>
        </Button>
      </div>
    </div>
  ) : (
    <form onSubmit={handleConfirm} className="space-y-5">
      <div className="flex items-center gap-3.5 rounded-2xl border border-border bg-muted/40 p-3">
        <img
          src={resolvePrimaryRoomImage(room)}
          alt={suiteLabel}
          referrerPolicy="no-referrer"
          className="h-16 w-24 rounded-xl object-cover shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold text-foreground truncate">{suiteLabel}</p>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            Up to {room.capacity} guests ·{" "}
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {formatMoney(room.price, room.currency)}
            </span>{" "}
            / night
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="sheet-check-in" className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" />
            Check-in
          </Label>
          <Input
            id="sheet-check-in"
            type="date"
            value={checkIn}
            min={new Date().toISOString().split("T")[0]}
            onChange={(e) => setCheckIn(e.target.value)}
            required
            className="rounded-xl font-mono text-xs"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sheet-check-out" className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" />
            Check-out
          </Label>
          <Input
            id="sheet-check-out"
            type="date"
            value={checkOut}
            min={checkIn || new Date().toISOString().split("T")[0]}
            onChange={(e) => setCheckOut(e.target.value)}
            required
            className="rounded-xl font-mono text-xs"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="sheet-guests" className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" />
          Guests
        </Label>
        <Input
          id="sheet-guests"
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

      {loyaltyAccount && loyaltyAccount.balance > 0 && pricing.maxPoints > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-[var(--accent-copper)]/25 bg-[var(--accent-copper)]/5 p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Gift className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
              Redeem Loyalty Points
            </span>
            <span className="font-mono font-semibold tabular-nums text-[var(--accent-copper)]">
              {loyaltyAccount.balance.toLocaleString()} pts available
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
            <span className="w-16 text-right font-mono text-xs font-semibold tabular-nums text-foreground">
              {Math.min(pointsToUse, pricing.maxPoints)} pts
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Rate: 1 pt = {formatMoney(POINT_DOLLAR_VALUE, room.currency)} (up to{" "}
            {pricing.maxPoints.toLocaleString()} pts on this stay).
          </p>
        </div>
      )}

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

      <Button
        type="submit"
        disabled={submitting || pricing.nights < 1}
        className="w-full h-11 rounded-xl ds-3d-copper-btn border-0 text-sm font-semibold"
      >
        {submitting ? "Confirming Reservation..." : "Confirm Reservation"}
      </Button>
      <p className="text-center text-[11px] text-muted-foreground">
        Instant confirmation · Free cancellation before check-in
      </p>
    </form>
  )

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="px-4 pb-6 pt-2 max-h-[92vh]">
          <DrawerHeader className="px-0 pb-3 text-left">
            <DrawerTitle className="font-display text-xl font-bold">
              Reserve Suite
            </DrawerTitle>
            <DrawerDescription>{suiteLabel}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto pr-0.5 pb-4">{body}</div>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg rounded-3xl p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            Reserve Suite
          </DialogTitle>
          <DialogDescription>{suiteLabel}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  )
}
