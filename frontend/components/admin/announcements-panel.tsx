"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  AlertCircle,
  Archive,
  Bell,
  Megaphone,
  MessageSquare,
  Plus,
  Send,
  X,
} from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { BentoKpiCard, StatusBadge } from "@/components/ds"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  announcementApi,
  type Announcement,
  type AnnouncementReply,
} from "@/lib/api"

const DEPARTMENTS = [
  "ALL",
  "HOUSEKEEPING",
  "FRONT_DESK",
  "MAINTENANCE",
  "FOOD_AND_BEVERAGE",
  "SECURITY",
  "MANAGEMENT",
] as const

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const

type DepartmentOption = (typeof DEPARTMENTS)[number]
type PriorityOption = (typeof PRIORITIES)[number]

const PRIORITY_BADGE_CLASS: Record<PriorityOption, string> = {
  LOW: "border-slate-500/35 bg-slate-500/15 text-slate-700 dark:text-slate-300",
  MEDIUM: "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  HIGH: "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  URGENT: "border-rose-500/45 bg-rose-500/15 text-rose-700 dark:text-rose-300",
}

const DEPT_LABELS: Record<string, string> = {
  ALL: "Hotel-Wide (All Staff)",
  HOUSEKEEPING: "Housekeeping",
  FRONT_DESK: "Front Desk",
  MAINTENANCE: "Maintenance",
  FOOD_AND_BEVERAGE: "Food & Beverage",
  SECURITY: "Security",
  MANAGEMENT: "Management",
}

export function AdminAnnouncementsPanel() {
  const { activePropertyPublicId } = useAuth()

  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deptFilter, setDeptFilter] = useState<string>("ALL_FILTER")
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "ARCHIVED">("ALL")

  // Create Modal
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [formTitle, setFormTitle] = useState("")
  const [formContent, setFormContent] = useState("")
  const [formDept, setFormDept] = useState<DepartmentOption>("ALL")
  const [formPriority, setFormPriority] = useState<PriorityOption>("MEDIUM")

  // Two-Way Thread Panel
  const [selected, setSelected] = useState<Announcement | null>(null)
  const [replies, setReplies] = useState<AnnouncementReply[]>([])
  const [loadingReplies, setLoadingReplies] = useState(false)
  const [replyText, setReplyText] = useState("")
  const [sendingReply, setSendingReply] = useState(false)
  const [archivingId, setArchivingId] = useState<string | null>(null)

  const fetchAnnouncements = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const page = await announcementApi.getVisibleAnnouncements(0, 100)
      setAnnouncements(page.content ?? [])
    } catch {
      setError("Failed to load announcements from backend.")
      setAnnouncements([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchAnnouncements()
  }, [fetchAnnouncements, activePropertyPublicId])

  const loadThread = useCallback(async (notice: Announcement) => {
    setSelected(notice)
    setReplyText("")
    setLoadingReplies(true)
    try {
      const thread = await announcementApi.getReplies(notice.publicId)
      setReplies(Array.isArray(thread) ? thread : [])
    } catch {
      toast.error("Failed to load replies for this announcement")
      setReplies([])
    } finally {
      setLoadingReplies(false)
    }
  }, [])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formTitle.trim() || !formContent.trim()) {
      toast.error("Title and message content are required")
      return
    }
    setCreating(true)
    try {
      const created = await announcementApi.createAnnouncement({
        title: formTitle.trim(),
        content: formContent.trim(),
        priority: formPriority,
        targetDepartment: formDept,
      })
      toast.success(`Published announcement to ${DEPT_LABELS[formDept] ?? formDept}`)
      setFormTitle("")
      setFormContent("")
      setFormDept("ALL")
      setFormPriority("MEDIUM")
      setShowCreate(false)
      await fetchAnnouncements()
      setSelected(created)
      setReplies([])
    } catch {
      toast.error("Failed to publish announcement")
    } finally {
      setCreating(false)
    }
  }

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected || !replyText.trim()) return
    setSendingReply(true)
    try {
      const saved = await announcementApi.addReply(selected.publicId, replyText.trim())
      setReplies((prev) => [...prev, saved])
      setReplyText("")
      toast.success("Reply posted to staff thread")
    } catch {
      toast.error("Failed to send reply")
    } finally {
      setSendingReply(false)
    }
  }

  const handleArchive = async (notice: Announcement) => {
    setArchivingId(notice.publicId)
    try {
      const updated = await announcementApi.archiveAnnouncement(notice.publicId)
      setAnnouncements((prev) =>
        prev.map((a) => (a.publicId === notice.publicId ? updated : a)),
      )
      if (selected?.publicId === notice.publicId) {
        setSelected(updated)
      }
      toast.success("Announcement archived")
    } catch {
      toast.error("Failed to archive announcement")
    } finally {
      setArchivingId(null)
    }
  }

  const filtered = useMemo(
    () =>
      announcements.filter((a) => {
        const matchesDept =
          deptFilter === "ALL_FILTER" || (a.targetDepartment ?? "ALL") === deptFilter
        const st = a.status ?? "ACTIVE"
        const matchesStatus = statusFilter === "ALL" || st === statusFilter
        return matchesDept && matchesStatus
      }),
    [announcements, deptFilter, statusFilter],
  )

  const activeCount = announcements.filter((a) => (a.status ?? "ACTIVE") === "ACTIVE").length
  const urgentCount = announcements.filter(
    (a) => (a.status ?? "ACTIVE") === "ACTIVE" && a.priority === "URGENT",
  ).length
  const hkCount = announcements.filter(
    (a) => (a.status ?? "ACTIVE") === "ACTIVE" && a.targetDepartment === "HOUSEKEEPING",
  ).length

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BentoKpiCard
          label="TOTAL NOTICES"
          value={announcements.length}
          accent="default"
          loading={loading}
          icon={<Megaphone className="h-4 w-4" />}
        />
        <BentoKpiCard
          label="ACTIVE BRIEFINGS"
          value={activeCount}
          accent="emerald"
          loading={loading}
          icon={<Bell className="h-4 w-4" />}
        />
        <BentoKpiCard
          label="URGENT ACTIVE"
          value={urgentCount}
          accent={urgentCount > 0 ? "rose" : "default"}
          loading={loading}
          icon={<AlertCircle className="h-4 w-4" />}
        />
        <BentoKpiCard
          label="HOUSEKEEPING"
          value={hkCount}
          accent="copper"
          loading={loading}
          icon={<MessageSquare className="h-4 w-4" />}
        />
      </div>

      {/* Filters + Publish CTA */}
      <div className="ds-3d-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="ds-3d-recessed h-9 rounded-xl px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
          >
            <option value="ALL_FILTER">All Notices (No Filter)</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {DEPT_LABELS[d]}
              </option>
            ))}
          </select>

          <div className="flex gap-1.5">
            {(["ALL", "ACTIVE", "ARCHIVED"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-xl border px-3 py-1.5 font-mono text-[11px] font-semibold uppercase transition-colors ${
                  statusFilter === st
                    ? "border-[#E08E45]/60 bg-[#E08E45]/18 text-foreground"
                    : "border-border bg-card/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" />
          New Announcement
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="ds-3d-card flex flex-col items-center justify-center gap-3 rounded-[20px] p-10 text-center"
        >
          <AlertCircle className="h-6 w-6 text-rose-500" />
          <p className="text-sm font-semibold text-foreground">{error}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Announcement List */}
          <div className="space-y-3 xl:col-span-7">
            {loading ? (
              <div className="h-48 w-full animate-pulse rounded-[20px] bg-muted/60" />
            ) : filtered.length === 0 ? (
              <div className="ds-3d-card flex flex-col items-center justify-center rounded-[20px] p-10 text-center">
                <Megaphone className="mb-3 h-8 w-8 text-muted-foreground opacity-60" />
                <p className="text-sm font-medium text-foreground">
                  No announcements match these filters
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Publish a targeted briefing for Housekeeping, Front Desk, or All Staff.
                </p>
              </div>
            ) : (
              filtered.map((notice) => {
                const isSelected = selected?.publicId === notice.publicId
                const priorityKey = (notice.priority ?? "MEDIUM") as PriorityOption
                const isArchived = notice.status === "ARCHIVED"
                return (
                  <div
                    key={notice.publicId}
                    role="button"
                    tabIndex={0}
                    onClick={() => void loadThread(notice)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        void loadThread(notice)
                      }
                    }}
                    className={`ds-3d-card cursor-pointer rounded-[20px] p-5 text-left transition-all ${
                      isSelected
                        ? "border-[#E08E45]/60 ring-1 ring-[#E08E45]/40"
                        : "hover:border-[#E08E45]/35"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm font-semibold text-foreground">
                            {notice.title}
                          </h3>
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${PRIORITY_BADGE_CLASS[priorityKey]}`}
                          >
                            {priorityKey}
                          </span>
                          <span className="inline-flex rounded-full border border-teal-500/35 bg-teal-500/12 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                            {DEPT_LABELS[notice.targetDepartment ?? "ALL"] ??
                              notice.targetDepartment}
                          </span>
                          {isArchived && <StatusBadge status="CANCELLED" label="Archived" />}
                        </div>
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {notice.content}
                        </p>
                      </div>

                      {!isArchived && (
                        <button
                          type="button"
                          disabled={archivingId === notice.publicId}
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleArchive(notice)
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                        >
                          <Archive className="h-3 w-3" />
                          Archive
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        By <strong className="text-foreground">{notice.createdByName || "Management"}</strong> ·{" "}
                        {new Date(notice.createdAt).toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[#E08E45]">
                        <MessageSquare className="h-3 w-3" />
                        View Thread
                      </span>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Two-Way Reply Thread Panel */}
          <div className="ds-3d-card flex flex-col rounded-[20px] p-5 xl:col-span-5">
            {!selected ? (
              <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                <MessageSquare className="mb-3 h-8 w-8 text-muted-foreground opacity-60" />
                <p className="text-sm font-medium text-foreground">
                  Select an announcement thread
                </p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  Review employee acknowledgements and reply directly to operational updates.
                </p>
              </div>
            ) : (
              <div className="flex h-full flex-col gap-4">
                <div className="border-b border-border/70 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-foreground">
                      {selected.title}
                    </h2>
                    <span className="rounded-full border border-teal-500/35 bg-teal-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-teal-700 dark:text-teal-300">
                      {DEPT_LABELS[selected.targetDepartment ?? "ALL"] ??
                        selected.targetDepartment}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">
                    {selected.content}
                  </p>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[340px] pr-1">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Staff Replies ({replies.length})
                  </p>
                  {loadingReplies ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Loading replies...
                    </p>
                  ) : replies.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                      No staff replies yet.
                    </p>
                  ) : (
                    replies.map((r) => (
                      <div
                        key={r.publicId}
                        className="rounded-xl border border-border/70 bg-muted/35 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-foreground">
                            {r.authorName || "Staff Member"}
                          </span>
                          <span className="font-mono text-muted-foreground">
                            {new Date(r.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-xs text-foreground/90">{r.message}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendReply} className="space-y-2 border-t border-border/70 pt-3">
                  <Textarea
                    placeholder="Write a reply to this thread..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    rows={2}
                    required
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="ds-3d-copper-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {sendingReply ? "Sending..." : "Post Reply"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Announcement Modal */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="New Staff Announcement"
        >
          <form
            onSubmit={handleCreate}
            className="ds-3d-card w-full max-w-lg rounded-[22px] p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-foreground">
                  Publish Staff Announcement
                </h2>
                <p className="text-xs text-muted-foreground">
                  Delivered immediately to the selected department workspace.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ann-title">Title</Label>
              <Input
                id="ann-title"
                placeholder="e.g., VIP Arrival Suite 402 — Priority Turnover"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                maxLength={200}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ann-dept">Target Department</Label>
                <select
                  id="ann-dept"
                  value={formDept}
                  onChange={(e) => setFormDept(e.target.value as DepartmentOption)}
                  className="ds-3d-recessed h-9 w-full rounded-xl px-3 text-xs font-medium text-foreground"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {DEPT_LABELS[d]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ann-priority">Priority</Label>
                <select
                  id="ann-priority"
                  value={formPriority}
                  onChange={(e) => setFormPriority(e.target.value as PriorityOption)}
                  className="ds-3d-recessed h-9 w-full rounded-xl px-3 text-xs font-medium text-foreground"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ann-content">Message</Label>
              <Textarea
                id="ann-content"
                placeholder="Share clear operational instructions..."
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
                rows={4}
                maxLength={2000}
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="ds-3d-copper-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                <Megaphone className="h-3.5 w-3.5" />
                {creating ? "Publishing..." : "Publish Announcement"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
