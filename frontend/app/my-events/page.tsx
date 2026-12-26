"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import {
  Calendar,
  Clock,
  PartyPopper,
  RefreshCw,
  Search,
  X,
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
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { GuestPortalShell, StatusBadge } from "@/components/ds"
import { ClientHubTabs } from "@/components/guest/client-hub-tabs"
import { ProtectedRoute } from "@/components/protected-route"
import {
  eventBookingApi,
  type EventBookingResponse,
} from "@/lib/api"
import { getEventImage } from "@/lib/hotel-media"

function formatDateTime(dateTime: string): string {
  return new Date(dateTime).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatMoney(price: number, currency?: string): string {
  const code = currency || "USD"
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(price)
  } catch {
    return `${price} ${code}`
  }
}

export default function MyEventsPage() {
  const [bookings, setBookings] = useState<EventBookingResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [eventTypeFilter, setEventTypeFilter] = useState("all")
  const [currentPage, setCurrentPage] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [cancelTarget, setCancelTarget] = useState<EventBookingResponse | null>(null)
  const [cancelling, setCancelling] = useState(false)

  const loadBookings = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await eventBookingApi.getMyBookings(currentPage, 50)
      setBookings(response.content ?? [])
      setTotalPages(response.totalPages ?? 0)
    } catch (err) {
      console.error("Failed to load event bookings:", err)
      setError("Unable to load your event bookings right now.")
    } finally {
      setLoading(false)
    }
  }, [currentPage])

  useEffect(() => {
    void loadBookings()
  }, [loadBookings])

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    try {
      await eventBookingApi.cancelBooking(cancelTarget.publicId, "Cancelled by user")
      toast.success(`Booking for "${cancelTarget.eventName}" cancelled.`)
      setCancelTarget(null)
      await loadBookings()
    } catch {
      toast.error("Failed to cancel event booking. Please try again.")
    } finally {
      setCancelling(false)
    }
  }

  const filteredBookings = bookings.filter((b) => {
    if (statusFilter !== "all" && b.status !== statusFilter) return false
    if (eventTypeFilter !== "all" && b.eventType !== eventTypeFilter) return false
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase()
      if (!b.eventName.toLowerCase().includes(q) && !b.eventType.toLowerCase().includes(q)) {
        return false
      }
    }
    return true
  })

  return (
    <ProtectedRoute>
      <GuestPortalShell>
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-copper)]">
                Guest Hub
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
                My Event Bookings
              </h1>
              <p className="text-sm text-muted-foreground">
                Manage your reserved spa rituals, wellness classes, and gatherings
              </p>
            </div>
            <ClientHubTabs />
          </div>

          <div className="ds-3d-card rounded-[20px] p-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search booked experiences..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 rounded-xl"
                />
              </div>
              <Select value={statusFilter} onValueChange={(v) => { setCurrentPage(0); setStatusFilter(v) }}>
                <SelectTrigger className="md:w-44 rounded-xl">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                  <SelectItem value="CANCELLED">Cancelled</SelectItem>
                </SelectContent>
              </Select>
              <Select value={eventTypeFilter} onValueChange={(v) => { setCurrentPage(0); setEventTypeFilter(v) }}>
                <SelectTrigger className="md:w-44 rounded-xl">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  <SelectItem value="SPA">Spa</SelectItem>
                  <SelectItem value="YOGA_CLASS">Yoga Class</SelectItem>
                  <SelectItem value="FITNESS">Fitness</SelectItem>
                  <SelectItem value="CONFERENCE">Conference</SelectItem>
                  <SelectItem value="WEDDING">Wedding</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="icon"
                aria-label="Clear filters"
                className="rounded-xl shrink-0"
                onClick={() => {
                  setSearchTerm("")
                  setStatusFilter("all")
                  setEventTypeFilter("all")
                  setCurrentPage(0)
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {error && (
            <div className="ds-3d-card rounded-[22px] p-8 text-center space-y-3">
              <p className="text-sm text-destructive font-medium">{error}</p>
              <Button variant="outline" size="sm" onClick={() => void loadBookings()} className="rounded-xl">
                <RefreshCw className="h-4 w-4 mr-2" />
                Retry
              </Button>
            </div>
          )}

          {loading && !error && (
            <div className="space-y-4">
              {[0, 1].map((i) => (
                <div key={i} className="ds-3d-card h-36 rounded-[22px] animate-pulse bg-muted/60" />
              ))}
            </div>
          )}

          {!loading && !error && filteredBookings.length === 0 && (
            <div className="ds-3d-card rounded-[24px] p-12 text-center space-y-3">
              <PartyPopper className="h-10 w-10 mx-auto text-muted-foreground" />
              <h2 className="font-display text-xl font-bold text-foreground">No event bookings found</h2>
              <p className="text-sm text-muted-foreground">
                Discover spa evenings, yoga sessions, and upcoming gatherings at Overlook Flagship.
              </p>
              <Button asChild className="rounded-xl ds-3d-copper-btn border-0 font-semibold">
                <Link href="/events">Browse Experiences</Link>
              </Button>
            </div>
          )}

          {!loading && !error && filteredBookings.length > 0 && (
            <div className="space-y-4">
              {filteredBookings.map((booking) => (
                <article
                  key={booking.publicId}
                  className="ds-3d-card rounded-[22px] p-4 flex flex-col sm:flex-row gap-4"
                >
                  <img
                    src={getEventImage(booking.eventType)}
                    alt={booking.eventName}
                    loading="lazy"
                    width={480}
                    height={300}
                    className="sm:w-48 h-36 sm:h-auto rounded-2xl object-cover shrink-0 bg-muted"
                  />
                  <div className="flex flex-1 flex-col justify-between gap-3 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <h2 className="font-display text-lg font-bold text-foreground">
                          {booking.eventName}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                            {booking.eventType}
                          </span>
                          <StatusBadge status={booking.status} />
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-lg font-bold tabular-nums text-foreground">
                          {formatMoney(booking.eventPrice, booking.eventCurrency)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">per person</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                        {formatDateTime(booking.eventStartAt)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                        Ends {formatDateTime(booking.eventEndAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/70">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Ref #{booking.publicId.slice(0, 8).toUpperCase()}
                      </span>
                      {(booking.status === "PENDING" || booking.status === "CONFIRMED") && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-xl text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => setCancelTarget(booking)}
                        >
                          Cancel Booking
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              ))}

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl"
                    disabled={currentPage === 0}
                    onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                  >
                    Previous
                  </Button>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    Page {currentPage + 1} of {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl"
                    disabled={currentPage >= totalPages - 1}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <Dialog open={Boolean(cancelTarget)} onOpenChange={(open) => { if (!open) setCancelTarget(null) }}>
          <DialogContent className="sm:max-w-md rounded-3xl">
            <DialogHeader>
              <DialogTitle className="font-display text-xl font-bold">Cancel Event Booking</DialogTitle>
              <DialogDescription>
                Are you sure you want to cancel your booking for &ldquo;{cancelTarget?.eventName}&rdquo;?
              </DialogDescription>
            </DialogHeader>
            <div className="flex gap-2.5 pt-2">
              <Button variant="outline" className="flex-1 rounded-xl" onClick={() => setCancelTarget(null)} disabled={cancelling}>
                Keep Booking
              </Button>
              <Button
                variant="destructive"
                className="flex-1 rounded-xl"
                onClick={() => void handleConfirmCancel()}
                disabled={cancelling}
              >
                {cancelling ? "Cancelling..." : "Confirm Cancellation"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </GuestPortalShell>
    </ProtectedRoute>
  )
}
