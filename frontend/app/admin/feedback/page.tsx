"use client"

import { useState, useEffect, useMemo } from "react"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { AdminLayout } from "@/components/admin/admin-layout"
import {
  BentoKpiCard,
  DsChartTooltip,
  DsDonutLegend,
  getSemanticChartColor,
} from "@/components/ds"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { 
  ArrowLeft, 
  Star, 
  MessageSquare, 
  Search, 
  Reply, 
  CheckCircle,
  Clock,
  User,
  Calendar,
  Hotel
} from "lucide-react"
import Link from "next/link"
import { feedbackApi } from "@/lib/api"
import type { Feedback } from "@/lib/api"
import { toast } from "sonner"
import { format } from "date-fns"
import { ProtectedRoute } from "@/components/protected-route"

export default function AdminFeedbackPage() {
  return (
    <ProtectedRoute requiredRole="ADMIN">
      <AdminFeedbackContent />
    </ProtectedRoute>
  )
}

function AdminFeedbackContent() {
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedRating, setSelectedRating] = useState("all")
  const [selectedStatus, setSelectedStatus] = useState("all")
  const [selectedFeedback, setSelectedFeedback] = useState<Feedback | null>(null)
  const [isReplyModalOpen, setIsReplyModalOpen] = useState(false)
  const [replyText, setReplyText] = useState("")
  const [submittingReply, setSubmittingReply] = useState(false)

  useEffect(() => {
    const fetchFeedbacks = async () => {
      try {
        setLoading(true)
        const response = await feedbackApi.getAllFeedbacks()
        setFeedbacks(response.content || [])
      } catch (error) {
        console.error('Failed to fetch feedbacks:', error)
        toast.error("Failed to load feedbacks")
        setFeedbacks([])
      } finally {
        setLoading(false)
      }
    }

    fetchFeedbacks()
  }, [])

  const filteredFeedbacks = feedbacks.filter(feedback => {
    const matchesSearch = 
      feedback.userName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (feedback.userEmail || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      (feedback.comment || "").toLowerCase().includes(searchTerm.toLowerCase())
    
    const matchesRating = selectedRating === "all" || feedback.rating.toString() === selectedRating
    const matchesStatus = selectedStatus === "all" || 
      (selectedStatus === "replied" && feedback.replies && feedback.replies.length > 0) ||
      (selectedStatus === "pending" && (!feedback.replies || feedback.replies.length === 0))
    
    return matchesSearch && matchesRating && matchesStatus
  })

  const getRatingBadge = (rating: number) => {
    const colors = {
      5: "bg-green-100 text-green-800",
      4: "bg-blue-100 text-blue-800", 
      3: "bg-yellow-100 text-yellow-800",
      2: "bg-orange-100 text-orange-800",
      1: "bg-red-100 text-red-800"
    }
    return colors[rating as keyof typeof colors] || "bg-gray-100 text-gray-800"
  }

  const getStatusBadge = (feedback: Feedback) => {
    if (feedback.replies && feedback.replies.length > 0) {
      return <Badge className="bg-green-100 text-green-800">Replied</Badge>
    }
    return <Badge variant="secondary">Pending</Badge>
  }

  const handleReplySubmit = async () => {
    if (!selectedFeedback || !replyText.trim()) return

    setSubmittingReply(true)
    try {
      await feedbackApi.replyToFeedback(selectedFeedback.publicId, replyText.trim())
      
      toast.success("Reply sent successfully!")
      setIsReplyModalOpen(false)
      setReplyText("")
      setSelectedFeedback(null)
      
      // Refresh feedbacks
      const response = await feedbackApi.getAllFeedbacks()
      setFeedbacks(response.content || [])
    } catch (error) {
      console.error("Failed to send reply:", error)
      toast.error("Failed to send reply. Please try again.")
    } finally {
      setSubmittingReply(false)
    }
  }

  const openReplyModal = (feedback: Feedback) => {
    setSelectedFeedback(feedback)
    setReplyText("") // Always start with empty text for new replies
    setIsReplyModalOpen(true)
  }

  const totalFeedbacks = feedbacks.length
  const averageRating = feedbacks.length > 0 
    ? (feedbacks.reduce((sum, f) => sum + f.rating, 0) / feedbacks.length).toFixed(1)
    : "0.0"
  const pendingReplies = feedbacks.filter(f => !f.replies || f.replies.length === 0).length
  const repliedCount = feedbacks.filter(f => f.replies && f.replies.length > 0).length

  const ratingDist = useMemo(
    () =>
      [5, 4, 3, 2, 1].map((stars) => ({
        name: `${stars}★`,
        count: feedbacks.filter((f) => Math.round(f.rating) === stars).length,
      })),
    [feedbacks],
  )

  const replyCoverage = useMemo(
    () => [
      { name: "Replied", value: repliedCount, color: "#34D399" },
      { name: "Pending", value: pendingReplies, color: "#E08E45" },
    ],
    [pendingReplies, repliedCount],
  )

  return (
    <AdminLayout
      title="Feedback Management"
      subtitle="Guest satisfaction distribution, review triage, and direct management responses"
    >
      <div className="space-y-6">
        {/* Overview KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <BentoKpiCard
            label="TOTAL FEEDBACKS"
            value={totalFeedbacks}
            accent="default"
            loading={loading}
            icon={<MessageSquare className="h-4 w-4" />}
          />
          <BentoKpiCard
            label="AVERAGE RATING"
            value={`${averageRating} / 5`}
            accent="copper"
            loading={loading}
            icon={<Star className="h-4 w-4" />}
          />
          <BentoKpiCard
            label="PENDING REPLIES"
            value={pendingReplies}
            accent={pendingReplies > 0 ? "amber" : "emerald"}
            loading={loading}
            icon={<Clock className="h-4 w-4" />}
          />
          <BentoKpiCard
            label="REPLIED"
            value={repliedCount}
            accent="emerald"
            loading={loading}
            icon={<CheckCircle className="h-4 w-4" />}
          />
        </div>

        {/* Live Rating Distribution & Response Coverage Charts */}
        {!loading && feedbacks.length > 0 && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="ds-3d-card rounded-[20px] p-5 lg:col-span-7">
              <h2 className="mb-3 font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                STAR RATING DISTRIBUTION (1★ – 5★)
              </h2>
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ratingDist} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/70" />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 11, fontFamily: "var(--font-mono)" }} className="text-muted-foreground" />
                    <Tooltip
                      cursor={false}
                      content={<DsChartTooltip valueFormatter={(v) => `${v} ${v === 1 ? "review" : "reviews"}`} hideZero />}
                    />
                    <Bar
                      dataKey="count"
                      maxBarSize={38}
                      radius={[8, 8, 0, 0]}
                      activeBar={{ fillOpacity: 1, stroke: "#FFF7ED", strokeWidth: 1 }}
                    >
                      {ratingDist.map((entry, idx) => (
                        <Cell key={entry.name} fill={getSemanticChartColor(entry.name, idx)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="ds-3d-card rounded-[20px] p-5 lg:col-span-5">
              <h2 className="mb-3 font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
                RESPONSE COVERAGE
              </h2>
              <div className="h-[165px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={replyCoverage}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={46}
                      outerRadius={72}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {replyCoverage.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={
                        <DsChartTooltip
                          valueFormatter={(v) => `${v} ${v === 1 ? "review" : "reviews"}`}
                        />
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <DsDonutLegend items={replyCoverage} />
            </div>
          </div>
        )}

      {/* Search and Filters */}
      <div className="flex gap-4 mb-6">
        <div className="flex-1">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by client name, email, or feedback content..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>
        
        <Select value={selectedRating} onValueChange={setSelectedRating}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Filter by Rating" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Ratings</SelectItem>
            <SelectItem value="5">5 Stars</SelectItem>
            <SelectItem value="4">4 Stars</SelectItem>
            <SelectItem value="3">3 Stars</SelectItem>
            <SelectItem value="2">2 Stars</SelectItem>
            <SelectItem value="1">1 Star</SelectItem>
          </SelectContent>
        </Select>

        <Select value={selectedStatus} onValueChange={setSelectedStatus}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Filter by Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="pending">Pending Reply</SelectItem>
            <SelectItem value="replied">Replied</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Feedbacks List */}
      <Card>
        <CardHeader>
          <CardTitle>Client Feedbacks</CardTitle>
          <CardDescription>
            {filteredFeedbacks.length} feedbacks found
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filteredFeedbacks.length === 0 ? (
            <div className="text-center py-8">
              <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold">No feedbacks found</h3>
              <p className="text-muted-foreground">No feedbacks match your search criteria.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredFeedbacks.map((feedback) => (
                <div key={feedback.id} className="p-6 border rounded-lg">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                        <span className="text-sm font-semibold text-primary">
                          {feedback.userName.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <p className="font-medium">{feedback.userName}</p>
                        <p className="text-sm text-muted-foreground">{feedback.userEmail}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div
                        className="inline-flex items-center gap-1 rounded-full border border-[#E08E45]/30 bg-[#E08E45]/10 px-2.5 py-1"
                        aria-label={`${feedback.rating} out of 5 stars`}
                      >
                        <span className="inline-flex items-center gap-0.5">
                          {[0, 1, 2, 3, 4].map((idx) => (
                            <Star
                              key={idx}
                              className={
                                idx < Math.round(feedback.rating)
                                  ? "h-3.5 w-3.5 fill-[#E08E45] text-[#E08E45]"
                                  : "h-3.5 w-3.5 text-muted-foreground/40"
                              }
                            />
                          ))}
                        </span>
                        <span className="ml-1 font-mono text-[11px] font-semibold text-foreground tabular-nums">
                          {Number(feedback.rating).toFixed(1)}
                        </span>
                      </div>
                      {getStatusBadge(feedback)}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                      {(feedback.reservation?.roomNumber || feedback.reservationNumber) && (
                        <span className="inline-flex items-center gap-1.5">
                          <Hotel className="h-4 w-4" />
                          <span>
                            {feedback.reservation?.roomNumber
                              ? `Room ${feedback.reservation.roomNumber}`
                              : `Ref ${feedback.reservationNumber}`}
                          </span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-4 w-4" />
                        <span>{format(new Date(feedback.createdAt), "MMM dd, yyyy")}</span>
                      </span>
                    </div>

                    {feedback.comment && (
                      <div className="rounded-xl border border-border/70 bg-muted/40 p-4 text-foreground">
                        <p className="text-sm leading-relaxed text-foreground">{feedback.comment}</p>
                      </div>
                    )}

                    {feedback.replies && feedback.replies.length > 0 && (
                      <div className="space-y-2">
                        {feedback.replies.map((reply, index) => (
                          <div key={reply.id} className="rounded-xl border border-[#E08E45]/30 bg-[#E08E45]/10 p-4 text-foreground">
                            <div className="flex items-center gap-2 mb-2">
                              <Reply className="h-4 w-4 text-[#E08E45]" />
                              <span className="text-sm font-medium text-foreground">
                                Admin Reply {(feedback.replies?.length ?? 0) > 1 ? `#${index + 1}` : ''}:
                              </span>
                              <span className="text-xs text-muted-foreground">
                                by {reply.adminUserName}
                              </span>
                            </div>
                            <p className="text-sm text-foreground">{reply.message}</p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {format(new Date(reply.createdAt), "MMM dd, yyyy 'at' HH:mm")}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex justify-end pt-3 border-t">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openReplyModal(feedback)}
                      >
                        <Reply className="h-4 w-4 mr-2" />
                        {feedback.replies && feedback.replies.length > 0 ? "Add Reply" : "Reply"}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Reply Modal */}
      <Dialog open={isReplyModalOpen} onOpenChange={setIsReplyModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Reply className="h-5 w-5 text-blue-600" />
              Reply to Feedback
            </DialogTitle>
            <DialogDescription>
              Respond to {selectedFeedback?.userName}&apos;s feedback
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="reply">Admin Reply</Label>
              <Textarea
                id="reply"
                placeholder="Write your reply to the client..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                className="min-h-[120px]"
              />
            </div>

            <div className="flex gap-3 pt-4">
              <Button
                variant="outline"
                onClick={() => setIsReplyModalOpen(false)}
                className="flex-1"
                disabled={submittingReply}
              >
                Cancel
              </Button>
              <Button
                onClick={handleReplySubmit}
                className="flex-1"
                disabled={submittingReply || !replyText.trim()}
              >
                {submittingReply ? "Sending..." : "Send Reply"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      </div>
    </AdminLayout>
  )
}
