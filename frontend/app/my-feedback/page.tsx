"use client"

import { useEffect, useState } from "react"
import { Calendar, MessageSquare, Plus, Star, User } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
  type Feedback,
  type Reservation,
} from "@/lib/api"

function parseLocalDate(value: string): Date {
  return value.includes("T") ? new Date(value) : new Date(`${value}T00:00:00`)
}

export default function MyFeedbackPage() {
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [selectedReservation, setSelectedReservation] = useState<Reservation | null>(null)
  const [formData, setFormData] = useState({ rating: 5, comment: "" })
  const [submitting, setSubmitting] = useState(false)

  const loadAll = async () => {
    try {
      setLoading(true)
      setError(null)
      const [feedbackRes, reservationRes] = await Promise.all([
        feedbackApi.getUserFeedbacks(),
        reservationApi.getMyReservations(0, 100),
      ])
      setFeedbacks(feedbackRes.content || [])
      setReservations((reservationRes.content || []) as unknown as Reservation[])
    } catch (err) {
      console.error("Failed to fetch feedback data:", err)
      setError("Unable to load your reviews right now.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAll()
  }, [])

  // Fixed: strictly compare UUIDv7 publicId (not legacy numeric id)
  const availableReservations = reservations.filter(
    (r) => !feedbacks.some((f) => f.reservationPublicId === r.publicId),
  )

  const handleSubmitFeedback = async () => {
    if (!selectedReservation) {
      toast.error("Please select a reservation.")
      return
    }
    if (feedbacks.some((f) => f.reservationPublicId === selectedReservation.publicId)) {
      toast.error("You have already submitted feedback for this reservation.")
      return
    }
    setSubmitting(true)
    try {
      await feedbackApi.createFeedback({
        reservationPublicId: selectedReservation.publicId,
        rating: formData.rating,
        comment: formData.comment,
      })
      toast.success("Feedback submitted successfully!")
      setIsCreateDialogOpen(false)
      setFormData({ rating: 5, comment: "" })
      setSelectedReservation(null)
      await loadAll()
    } catch (err) {
      const msg = err instanceof Error ? err.message : ""
      toast.error(
        msg.includes("already exists")
          ? "You have already submitted feedback for this reservation."
          : "Failed to submit feedback. Please try again.",
      )
    } finally {
      setSubmitting(false)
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
                My Reviews
              </h1>
              <p className="text-sm text-muted-foreground">
                Share post-stay feedback and view responses from the Overlook team
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <ClientHubTabs />
              <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                <DialogTrigger asChild>
                  <Button className="rounded-xl ds-3d-copper-btn border-0 font-semibold">
                    <Plus className="h-4 w-4 mr-2" />
                    New Review
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-lg rounded-3xl">
                  <DialogHeader>
                    <DialogTitle className="font-display text-xl font-bold">Submit Feedback</DialogTitle>
                    <DialogDescription>
                      Select a stay and share your thoughts with our hospitality team
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-5">
                    <div className="space-y-2">
                      <Label htmlFor="review-reservation">Reservation</Label>
                      <Select
                        onValueChange={(val) => {
                          const found = availableReservations.find((r) => r.publicId === val)
                          setSelectedReservation(found || null)
                        }}
                      >
                        <SelectTrigger id="review-reservation" className="rounded-xl">
                          <SelectValue placeholder="Choose a reservation" />
                        </SelectTrigger>
                        <SelectContent>
                          {availableReservations.length === 0 ? (
                            <div className="p-3 text-center text-xs text-muted-foreground">
                              No reservations available for review
                            </div>
                          ) : (
                            availableReservations.map((r) => (
                              <SelectItem key={r.publicId} value={r.publicId}>
                                Room {r.roomNumber} ·{" "}
                                {parseLocalDate(r.checkInDate || r.checkIn).toLocaleDateString()} –{" "}
                                {parseLocalDate(r.checkOutDate || r.checkOut).toLocaleDateString()}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Rating</Label>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setFormData((prev) => ({ ...prev, rating: star }))}
                            aria-label={`Rate ${star} stars`}
                            className="p-0.5 focus:outline-none"
                          >
                            <Star
                              className={`h-7 w-7 ${
                                star <= formData.rating
                                  ? "text-amber-500 fill-amber-500"
                                  : "text-muted-foreground/40"
                              }`}
                            />
                          </button>
                        ))}
                        <span className="ml-2 font-mono text-xs text-muted-foreground">
                          {formData.rating}/5
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="review-comment">Comment</Label>
                      <Textarea
                        id="review-comment"
                        placeholder="Share what stood out during your stay..."
                        value={formData.comment}
                        onChange={(e) => setFormData((prev) => ({ ...prev, comment: e.target.value }))}
                        rows={4}
                        className="rounded-xl"
                      />
                    </div>

                    <div className="flex gap-2.5 pt-2">
                      <Button variant="outline" className="flex-1 rounded-xl" onClick={() => setIsCreateDialogOpen(false)}>
                        Cancel
                      </Button>
                      <Button
                        className="flex-1 rounded-xl ds-3d-copper-btn border-0 font-semibold"
                        onClick={() => void handleSubmitFeedback()}
                        disabled={submitting || !selectedReservation || availableReservations.length === 0}
                      >
                        {submitting ? "Submitting..." : "Submit Review"}
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>

          {error && (
            <div className="ds-3d-card rounded-[22px] p-8 text-center text-sm text-destructive">
              {error}
            </div>
          )}

          {loading && !error && (
            <div className="space-y-4">
              {[0, 1].map((i) => (
                <div key={i} className="ds-3d-card h-36 rounded-[22px] animate-pulse bg-muted/60" />
              ))}
            </div>
          )}

          {!loading && !error && feedbacks.length === 0 && (
            <div className="ds-3d-card rounded-[24px] p-12 text-center space-y-3">
              <MessageSquare className="h-10 w-10 mx-auto text-muted-foreground" />
              <h2 className="font-display text-xl font-bold text-foreground">No reviews submitted yet</h2>
              <p className="text-sm text-muted-foreground">
                Your reflections help us refine every Overlook stay.
              </p>
              <Button onClick={() => setIsCreateDialogOpen(true)} className="rounded-xl ds-3d-copper-btn border-0 font-semibold">
                <Plus className="h-4 w-4 mr-2" />
                Submit Your First Review
              </Button>
            </div>
          )}

          {!loading && !error && feedbacks.length > 0 && (
            <div className="space-y-4">
              {feedbacks.map((feedback) => (
                <article key={feedback.publicId ?? feedback.id} className="ds-3d-card rounded-[22px] p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h2 className="font-display text-base font-bold text-foreground">
                          Reservation #{feedback.reservationNumber || feedback.reservationPublicId?.slice(0, 8).toUpperCase()}
                        </h2>
                        <StatusBadge
                          status={feedback.replies && feedback.replies.length > 0 ? "CONFIRMED" : "PENDING"}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {new Date(feedback.createdAt).toLocaleDateString()}
                        </span>
                        {feedback.userName && (
                          <span className="inline-flex items-center gap-1">
                            <User className="h-3.5 w-3.5" />
                            {feedback.userName}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5" aria-label={`${feedback.rating} out of 5 stars`}>
                      {Array.from({ length: 5 }, (_, i) => (
                        <Star
                          key={i}
                          className={`h-4 w-4 ${
                            i < feedback.rating
                              ? "text-amber-500 fill-amber-500"
                              : "text-muted-foreground/30"
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {feedback.comment && (
                    <p className="text-sm text-foreground/90 leading-relaxed">{feedback.comment}</p>
                  )}

                  {feedback.replies && feedback.replies.length > 0 && (
                    <div className="space-y-2.5 pt-2">
                      {feedback.replies.map((reply) => (
                        <div key={reply.id} className="rounded-2xl border border-border bg-muted/40 p-3.5 text-sm">
                          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground mb-1">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                              <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                              Hotel Response · {reply.adminUserName}
                            </span>
                            <span className="font-mono">{new Date(reply.createdAt).toLocaleDateString()}</span>
                          </div>
                          <p className="text-sm text-foreground/90">{reply.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </GuestPortalShell>
    </ProtectedRoute>
  )
}
