"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { format } from "date-fns"
import {
  CalendarDays,
  MessageSquare,
  Star,
  Users,
  XCircle,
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
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { GuestPortalShell, StatusBadge } from "@/components/ds"
import { ClientHubTabs } from "@/components/guest/client-hub-tabs"
import { ProtectedRoute } from "@/components/protected-route"
import {
  feedbackApi,
  reservationApi,
  type FeedbackResponse,
  type ReservationResponse,
} from "@/lib/api"
import { getSuiteImage } from "@/lib/hotel-media"

function parseLocalDate(value: string): Date {
  return value.includes("T") ? new Date(value) : new Date(`${value}T00:00:00`)
}

function formatMoney(amount: number, currency?: string): string {
  const code = currency || "USD"
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${amount} ${code}`
  }
}

export default function MyReservationsPage() {
  const [reservations, setReservations] = useState<ReservationResponse[]>([])
  const [feedbacks, setFeedbacks] = useState<FeedbackResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [selectedReservation, setSelectedReservation] = useState<ReservationResponse | null>(null)
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false)
  const [feedbackData, setFeedbackData] = useState({ rating: 5, comment: "" })
  const [submittingFeedback, setSubmittingFeedback] = useState(false)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const loadReservations = async () => {
    setLoading(true)
    setError(null)
    try {
      const [reservationResponse, feedbackResponse] = await Promise.all([
        reservationApi.getMyReservations(0, 100),
        feedbackApi.getUserFeedbacks(),
      ])
      setReservations(reservationResponse.content || [])
      setFeedbacks(feedbackResponse.content || [])
    } catch (err) {
      console.error("Failed to fetch reservations:", err)
      setError("Unable to load your reservations right now.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadReservations()
  }, [])

  const filteredReservations = reservations.filter((r) =>
    statusFilter === "all" ? true : r.status === statusFilter,
  )

  const isPastReservation = (checkOut: string) => parseLocalDate(checkOut) < new Date()
  const getFeedbackForReservation = (publicId: string) =>
    feedbacks.find((f) => f.reservationPublicId === publicId)
  const canLeaveFeedback = (r: ReservationResponse) =>
    isPastReservation(r.checkOut) && r.status === "CONFIRMED"
  const canCancelReservation = (r: ReservationResponse) =>
    (r.status === "CONFIRMED" || r.status === "PENDING") && !isPastReservation(r.checkOut)

  const handleCancelReservation = async (publicId: string) => {
    setCancellingId(publicId)
    try {
      await reservationApi.cancelReservation(publicId)
      toast.success("Reservation cancelled successfully.")
      await loadReservations()
    } catch {
      toast.error("Failed to cancel reservation.")
    } finally {
      setCancellingId(null)
    }
  }

  const handleFeedbackSubmit = async () => {
    if (!selectedReservation) return
    setSubmittingFeedback(true)
    try {
      await feedbackApi.createFeedback({
        reservationPublicId: selectedReservation.publicId,
        rating: feedbackData.rating,
        comment: feedbackData.comment,
      })
      toast.success("Feedback submitted successfully!")
      setIsFeedbackModalOpen(false)
      setFeedbackData({ rating: 5, comment: "" })
      setSelectedReservation(null)
      await loadReservations()
    } catch (err) {
      const msg = err instanceof Error ? err.message : ""
      toast.error(
        msg.includes("already exists")
          ? "You have already submitted feedback for this reservation."
          : "Failed to submit feedback. Please try again.",
      )
    } finally {
      setSubmittingFeedback(false)
    }
  }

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
                My Stays
              </h1>
              <p className="text-sm text-muted-foreground">
                View upcoming arrivals, manage cancellations, and share post-stay reviews
              </p>
            </div>
            <ClientHubTabs />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-48 rounded-xl bg-card">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                <SelectItem value="PENDING">Pending</SelectItem>
                <SelectItem value="CANCELLED">Cancelled</SelectItem>
              </SelectContent>
            </Select>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {filteredReservations.length} {filteredReservations.length === 1 ? "stay" : "stays"}
            </span>
          </div>

          {error && (
            <div className="ds-3d-card rounded-[22px] p-8 text-center space-y-3">
              <p className="text-sm text-destructive font-medium">{error}</p>
              <Button variant="outline" size="sm" className="rounded-xl" onClick={() => void loadReservations()}>
                Retry
              </Button>
            </div>
          )}

          {loading && !error && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="ds-3d-card h-80 rounded-[22px] animate-pulse bg-muted/60" />
              ))}
            </div>
          )}

          {!loading && !error && filteredReservations.length === 0 && (
            <div className="ds-3d-card rounded-[24px] p-12 text-center space-y-3">
              <CalendarDays className="h-10 w-10 mx-auto text-muted-foreground" />
              <h2 className="font-display text-xl font-bold text-foreground">No reservations found</h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Explore our sunlit alpine suites to book your next stay at Overlook Flagship.
              </p>
              <Button asChild className="rounded-xl ds-3d-copper-btn border-0 font-semibold">
                <Link href="/rooms">Browse Suites</Link>
              </Button>
            </div>
          )}

          {!loading && !error && filteredReservations.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredReservations.map((reservation) => {
                const feedback = getFeedbackForReservation(reservation.publicId)
                return (
                  <article
                    key={reservation.publicId}
                    className="ds-3d-card rounded-[22px] overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
                      <img
                        src={getSuiteImage(reservation.roomType)}
                        alt={`Room ${reservation.roomNumber}`}
                        loading="lazy"
                        width={600}
                        height={338}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute top-3 right-3">
                        <StatusBadge status={reservation.status} />
                      </div>
                    </div>

                    <div className="p-5 flex flex-1 flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h2 className="font-display text-lg font-bold text-foreground">
                              {reservation.roomType === "DELUXE" || reservation.roomType === "FAMILY"
                                ? `Suite ${reservation.roomNumber}`
                                : `Room ${reservation.roomNumber}`}
                            </h2>
                            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              {reservation.roomType} · #{reservation.publicId.slice(0, 8).toUpperCase()}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1.5 text-xs text-muted-foreground">
                          <p className="flex items-center gap-2">
                            <CalendarDays className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                            <span>
                              {format(parseLocalDate(reservation.checkIn), "MMM dd, yyyy")} –{" "}
                              {format(parseLocalDate(reservation.checkOut), "MMM dd, yyyy")}
                            </span>
                          </p>
                          <p className="flex items-center gap-2">
                            <Users className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                            <span>
                              {reservation.numberOfGuests}{" "}
                              {reservation.numberOfGuests === 1 ? "guest" : "guests"}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-border/70">
                          <span className="text-xs text-muted-foreground">Total Stay</span>
                          <span className="font-mono text-lg font-bold tabular-nums text-foreground">
                            {formatMoney(reservation.totalPrice, reservation.currency)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {canCancelReservation(reservation) && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full rounded-xl text-destructive border-destructive/30 hover:bg-destructive/10"
                            disabled={cancellingId === reservation.publicId}
                            onClick={() => void handleCancelReservation(reservation.publicId)}
                          >
                            <XCircle className="h-4 w-4 mr-2" />
                            {cancellingId === reservation.publicId ? "Cancelling..." : "Cancel Reservation"}
                          </Button>
                        )}

                        {canLeaveFeedback(reservation) &&
                          (feedback ? (
                            <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2 text-xs">
                              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                                <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
                                <span>Your Rating: {feedback.rating}/5</span>
                              </div>
                              {feedback.comment && (
                                <p className="text-muted-foreground">{feedback.comment}</p>
                              )}
                              {feedback.replies && feedback.replies.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                  {feedback.replies.map((reply) => (
                                    <div key={reply.id} className="rounded-lg bg-card border border-border p-2">
                                      <p className="flex items-center gap-1 font-medium text-foreground">
                                        <MessageSquare className="h-3 w-3 text-[var(--accent-copper)]" />
                                        Hotel Reply · {reply.adminUserName}
                                      </p>
                                      <p className="text-muted-foreground mt-0.5">{reply.message}</p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedReservation(reservation)
                                setIsFeedbackModalOpen(true)
                              }}
                              className="w-full rounded-xl"
                            >
                              <Star className="h-4 w-4 mr-2" />
                              Leave Review
                            </Button>
                          ))}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>

        <Dialog open={isFeedbackModalOpen} onOpenChange={setIsFeedbackModalOpen}>
          <DialogContent className="sm:max-w-md rounded-3xl">
            <DialogHeader>
              <DialogTitle className="font-display text-xl font-bold flex items-center gap-2">
                <Star className="h-5 w-5 text-amber-500" />
                Leave Feedback
              </DialogTitle>
              <DialogDescription>
                Share your experience for Room {selectedReservation?.roomNumber}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Rating</Label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFeedbackData((prev) => ({ ...prev, rating: star }))}
                      aria-label={`Rate ${star} stars`}
                      className="p-0.5 focus:outline-none"
                    >
                      <Star
                        className={`h-7 w-7 ${
                          star <= feedbackData.rating
                            ? "text-amber-500 fill-amber-500"
                            : "text-muted-foreground/40"
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 font-mono text-xs text-muted-foreground">
                    {feedbackData.rating}/5
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="stay-comment">Comment (Optional)</Label>
                <Textarea
                  id="stay-comment"
                  placeholder="Tell us about your stay..."
                  value={feedbackData.comment}
                  onChange={(e) => setFeedbackData((prev) => ({ ...prev, comment: e.target.value }))}
                  className="min-h-[100px] rounded-xl"
                />
              </div>
              <div className="flex gap-2.5 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setIsFeedbackModalOpen(false)}
                  className="flex-1 rounded-xl"
                  disabled={submittingFeedback}
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => void handleFeedbackSubmit()}
                  className="flex-1 rounded-xl ds-3d-copper-btn border-0 font-semibold"
                  disabled={submittingFeedback}
                >
                  {submittingFeedback ? "Submitting..." : "Submit Review"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </GuestPortalShell>
    </ProtectedRoute>
  )
}
