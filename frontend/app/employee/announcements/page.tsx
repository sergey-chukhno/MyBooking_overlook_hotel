"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { MessageSquare, Clock, AlertTriangle, Info, CheckCircle, Send } from "lucide-react"
import { StaffWorkspaceShell } from "@/components/employee/staff-workspace-shell"
import { useAuth } from "@/components/auth-provider"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { announcementApi, type Announcement as ApiAnnouncement } from "@/lib/api"

interface Announcement {
  id: string
  title: string
  content: string
  type: "info" | "urgent" | "success" | "warning"
  author: string
  authorRole: string
  createdAt: string
  isRead: boolean
  requiresResponse: boolean
  isArchived: boolean
  responses?: AnnouncementResponse[]
}

interface AnnouncementResponse {
  id: string
  employeeId: string
  employeeName: string
  content: string
  createdAt: string
}

/**
 * Ephemeral in-memory read-tracking map scoped per user across SPA route navigation.
 * Honors the zero-WebStorage security invariant (persistent cross-user read receipts
 * land with Phase 5 DB/WebSocket announcements).
 */
const readAnnouncementsMemory = new Map<string, Set<string>>()

function loadReadIds(userPublicId: string): Set<string> {
  return readAnnouncementsMemory.get(userPublicId) ?? new Set()
}

function saveReadIds(userPublicId: string, ids: Set<string>): void {
  readAnnouncementsMemory.set(userPublicId, new Set(ids))
}

function mapApiAnnouncement(item: ApiAnnouncement, readIds: Set<string>): Announcement {
  const typeMap: Record<string, Announcement["type"]> = {
    URGENT: "urgent",
    HIGH: "urgent",
    MEDIUM: "warning",
    LOW: "info",
  }
  return {
    id: item.publicId,
    title: item.title,
    content: item.content,
    type: typeMap[item.priority] ?? "info",
    author: item.createdByName || "Hotel Management",
    authorRole: item.targetRole || "Management",
    createdAt: item.createdAt,
    isRead: readIds.has(item.publicId),
    requiresResponse: item.priority === "URGENT" || item.priority === "HIGH",
    isArchived: item.status === "ARCHIVED",
    responses: [],
  }
}

export default function EmployeeAnnouncements() {
  const { user: employee, isLoading } = useAuth()
  const router = useRouter()
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [fetching, setFetching] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null)
  const [showAnnouncementDialog, setShowAnnouncementDialog] = useState(false)
  const [responseText, setResponseText] = useState("")
  const [submittingReply, setSubmittingReply] = useState(false)

  useEffect(() => {
    if (!isLoading && !employee) {
      router.push("/login")
      return
    }
    if (!isLoading && employee) {
      let active = true
      setFetching(true)
      setFetchError(null)
      const readIds = loadReadIds(employee.publicId)
      announcementApi
        .getVisibleAnnouncements(0, 50)
        .then((page) => {
          if (!active) return
          const items = Array.isArray(page?.content)
            ? page.content.map((item) => mapApiAnnouncement(item, readIds))
            : []
          setAnnouncements(items)
        })
        .catch(() => {
          if (!active) return
          setFetchError("Failed to load announcements from backend.")
          setAnnouncements([])
        })
        .finally(() => {
          if (active) setFetching(false)
        })
      return () => {
        active = false
      }
    }
  }, [employee, isLoading, router])

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        Loading...
      </div>
    )
  }

  if (!employee) {
    return null
  }

  const getAnnouncementIcon = (type: Announcement["type"]) => {
    switch (type) {
      case "urgent":
        return <AlertTriangle className="h-5 w-5 shrink-0 text-rose-500" />
      case "warning":
        return <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500" />
      case "success":
        return <CheckCircle className="h-5 w-5 shrink-0 text-emerald-500" />
      case "info":
      default:
        return <Info className="h-5 w-5 shrink-0 text-sky-500" />
    }
  }

  const getAnnouncementColor = (type: Announcement["type"]) => {
    switch (type) {
      case "urgent":
        return "border-l-rose-500 bg-rose-500/8"
      case "warning":
        return "border-l-amber-500 bg-amber-500/8"
      case "success":
        return "border-l-emerald-500 bg-emerald-500/8"
      case "info":
      default:
        return "border-l-[#E08E45] bg-card"
    }
  }

  const handleAnnouncementClick = async (announcement: Announcement) => {
    const updatedAnnouncement = { ...announcement, isRead: true }
    setSelectedAnnouncement(updatedAnnouncement)
    setResponseText("")
    setShowAnnouncementDialog(true)

    if (!announcement.isRead) {
      const readIds = loadReadIds(employee.publicId)
      readIds.add(announcement.id)
      saveReadIds(employee.publicId, readIds)
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === announcement.id ? { ...a, isRead: true } : a)),
      )
    }

    try {
      const replies = await announcementApi.getReplies(announcement.id)
      const mappedReplies: AnnouncementResponse[] = replies.map((r) => ({
        id: r.publicId,
        employeeId: r.userPublicId,
        employeeName: r.authorName,
        content: r.message,
        createdAt: r.createdAt,
      }))
      setSelectedAnnouncement((prev) =>
        prev && prev.id === announcement.id ? { ...prev, responses: mappedReplies } : prev,
      )
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === announcement.id ? { ...a, responses: mappedReplies } : a)),
      )
    } catch {
      // Keep dialog open without faking replies
    }
  }

  const handleSubmitResponse = async () => {
    if (!selectedAnnouncement || !responseText.trim() || submittingReply) return

    setSubmittingReply(true)
    try {
      const saved = await announcementApi.addReply(selectedAnnouncement.id, responseText.trim())
      const newResponse: AnnouncementResponse = {
        id: saved.publicId,
        employeeId: saved.userPublicId,
        employeeName:
          saved.authorName || `${employee.firstName} ${employee.lastName}`.trim() || employee.email,
        content: saved.message,
        createdAt: saved.createdAt,
      }

      setAnnouncements((prev) =>
        prev.map((a) =>
          a.id === selectedAnnouncement.id
            ? { ...a, responses: [...(a.responses || []), newResponse] }
            : a,
        ),
      )
      setSelectedAnnouncement((prev) =>
        prev ? { ...prev, responses: [...(prev.responses || []), newResponse] } : prev,
      )
      setResponseText("")
      setShowAnnouncementDialog(false)
      toast.success("Response sent to management")
    } catch {
      toast.error("Failed to submit reply.")
    } finally {
      setSubmittingReply(false)
    }
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  }

  const unreadCount = announcements.filter((a) => !a.isRead).length

  return (
    <StaffWorkspaceShell
      title="Team Announcements"
      subtitle="Live property briefings and operational notices"
      headerActions={
        unreadCount > 0 ? (
          <Badge variant="destructive" className="font-mono text-xs tabular-nums">
            {unreadCount} unread
          </Badge>
        ) : undefined
      }
    >
      <div className="mx-auto max-w-4xl">
        {fetchError && (
          <Card className="mb-4 border-rose-500/35 bg-rose-500/10">
            <CardContent className="p-4 text-sm text-rose-700 dark:text-rose-300">
              {fetchError}
            </CardContent>
          </Card>
        )}

        <div className="space-y-4">
          {fetching ? (
            <Card className="ds-3d-card rounded-[20px]">
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                Loading announcements...
              </CardContent>
            </Card>
          ) : announcements.length === 0 ? (
            <Card className="ds-3d-card rounded-[20px]">
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                No announcements published for your property yet.
              </CardContent>
            </Card>
          ) : (
            announcements.map((announcement) => (
              <Card
                key={announcement.id}
                className={`cursor-pointer border-l-4 transition-all hover:border-[#E08E45]/60 hover:shadow-md ${getAnnouncementColor(
                  announcement.type,
                )} ${!announcement.isRead ? "ring-1 ring-[#E08E45]/45" : ""}`}
                onClick={() => void handleAnnouncementClick(announcement)}
              >
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      {getAnnouncementIcon(announcement.type)}
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex items-center gap-2">
                          <h3
                            className={`truncate font-display text-sm ${
                              !announcement.isRead
                                ? "font-bold text-foreground"
                                : "font-medium text-foreground/85"
                            }`}
                          >
                            {announcement.title}
                          </h3>
                          {!announcement.isRead && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-[#E08E45]"
                              aria-label="Unread"
                            />
                          )}
                        </div>
                        <p className="mb-2.5 line-clamp-2 text-xs text-muted-foreground">
                          {announcement.content}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDate(announcement.createdAt)}
                          </span>
                          <span>
                            By {announcement.author} • {announcement.authorRole}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {announcement.requiresResponse && (
                        <Badge variant="outline" className="border-amber-500/40 bg-amber-500/12 text-[10px] text-amber-800 dark:text-amber-300">
                          Response Required
                        </Badge>
                      )}
                      {announcement.responses && announcement.responses.length > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                          <MessageSquare className="h-3 w-3" />
                          {announcement.responses.length}
                        </span>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        {/* Announcement Details & Two-Way Reply Dialog */}
        <Dialog open={showAnnouncementDialog} onOpenChange={setShowAnnouncementDialog}>
          <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto border-border bg-card text-foreground">
            <DialogHeader>
              <DialogTitle className="font-display flex items-center gap-2">
                {selectedAnnouncement && getAnnouncementIcon(selectedAnnouncement.type)}
                {selectedAnnouncement?.title}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                By {selectedAnnouncement?.author} • {selectedAnnouncement?.authorRole} •{" "}
                {selectedAnnouncement && formatDate(selectedAnnouncement.createdAt)}
              </DialogDescription>
            </DialogHeader>

            {selectedAnnouncement && (
              <div className="space-y-5">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                  {selectedAnnouncement.content}
                </p>

                {/* Existing Thread Replies */}
                {selectedAnnouncement.responses && selectedAnnouncement.responses.length > 0 && (
                  <div className="space-y-3 border-t border-border/70 pt-4">
                    <h4 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Thread Replies ({selectedAnnouncement.responses.length})
                    </h4>
                    <div className="space-y-2.5">
                      {selectedAnnouncement.responses.map((response) => (
                        <div
                          key={response.id}
                          className="rounded-xl border border-border/70 bg-muted/40 p-3.5"
                        >
                          <div className="flex items-start gap-3">
                            <Avatar className="h-8 w-8">
                              <AvatarFallback className="bg-[#E08E45]/15 font-mono text-xs text-[#A85917] dark:text-[#F0A45D]">
                                {response.employeeName
                                  .split(" ")
                                  .map((n) => n[0])
                                  .join("")
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="mb-1 flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-foreground">
                                  {response.employeeName}
                                </span>
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  {formatDate(response.createdAt)}
                                </span>
                              </div>
                              <p className="text-xs text-foreground/90">{response.content}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Always-available Reply Composer on Active Announcements */}
                {!selectedAnnouncement.isArchived && (
                  <div className="space-y-3 border-t border-border/70 pt-4">
                    <h4 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {selectedAnnouncement.requiresResponse
                        ? "Your Response (Required)"
                        : "Reply to Thread"}
                    </h4>
                    <Textarea
                      placeholder="Write a reply or operational update for management..."
                      value={responseText}
                      onChange={(e) => setResponseText(e.target.value)}
                      rows={3}
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleSubmitResponse()}
                        disabled={!responseText.trim() || submittingReply}
                        className="ds-3d-copper-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {submittingReply ? "Sending..." : "Send Response"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </StaffWorkspaceShell>
  )
}
