"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Bell, MessageSquare, Clock, AlertTriangle, Info, CheckCircle, Send, Eye, Users } from "lucide-react"
import EmployeeNavigation from "@/components/employee-navigation"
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
  responses?: AnnouncementResponse[]
  readBy?: string[]
}

interface AnnouncementResponse {
  id: string
  employeeId: string
  employeeName: string
  content: string
  createdAt: string
}

function mapApiAnnouncement(item: ApiAnnouncement): Announcement {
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
    isRead: false,
    requiresResponse: item.priority === "URGENT" || item.priority === "HIGH",
    responses: [],
    readBy: [],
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

  useEffect(() => {
    if (!isLoading && !employee) {
      router.push("/login")
      return
    }
    if (!isLoading && employee) {
      let active = true
      setFetching(true)
      setFetchError(null)
      announcementApi
        .getVisibleAnnouncements(0, 50)
        .then((page) => {
          if (!active) return
          const items = Array.isArray(page?.content) ? page.content.map(mapApiAnnouncement) : []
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
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>
  }

  if (!employee) {
    return null
  }

  const getAnnouncementIcon = (type: Announcement["type"]) => {
    switch (type) {
      case "urgent":
        return <AlertTriangle className="h-5 w-5 text-red-600" />
      case "warning":
        return <AlertTriangle className="h-5 w-5 text-yellow-600" />
      case "success":
        return <CheckCircle className="h-5 w-5 text-green-600" />
      case "info":
      default:
        return <Info className="h-5 w-5 text-blue-600" />
    }
  }

  const getAnnouncementColor = (type: Announcement["type"]) => {
    switch (type) {
      case "urgent":
        return "border-l-red-500 bg-red-50"
      case "warning":
        return "border-l-yellow-500 bg-yellow-50"
      case "success":
        return "border-l-green-500 bg-green-50"
      case "info":
      default:
        return "border-l-blue-500 bg-blue-50"
    }
  }

  const handleAnnouncementClick = async (announcement: Announcement) => {
    setSelectedAnnouncement(announcement)
    setShowAnnouncementDialog(true)

    if (!announcement.isRead) {
      setAnnouncements((prev) =>
        prev.map((a) =>
          a.id === announcement.id ? { ...a, isRead: true, readBy: [...(a.readBy || []), employee.publicId] } : a,
        ),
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
      setSelectedAnnouncement((prev) => (prev && prev.id === announcement.id ? { ...prev, responses: mappedReplies } : prev))
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === announcement.id ? { ...a, responses: mappedReplies } : a)),
      )
    } catch {
      // Keep dialog open without faking replies
    }
  }

  const handleSubmitResponse = async () => {
    if (!selectedAnnouncement || !responseText.trim()) return

    try {
      const saved = await announcementApi.addReply(selectedAnnouncement.id, responseText.trim())
      const newResponse: AnnouncementResponse = {
        id: saved.publicId,
        employeeId: saved.userPublicId,
        employeeName: saved.authorName || `${employee.firstName} ${employee.lastName}`.trim() || employee.email,
        content: saved.message,
        createdAt: saved.createdAt,
      }

      setAnnouncements((prev) =>
        prev.map((a) =>
          a.id === selectedAnnouncement.id ? { ...a, responses: [...(a.responses || []), newResponse] } : a,
        ),
      )
      setSelectedAnnouncement((prev) =>
        prev ? { ...prev, responses: [...(prev.responses || []), newResponse] } : prev,
      )
      setResponseText("")
      setShowAnnouncementDialog(false)
    } catch {
      setFetchError("Failed to submit reply.")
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
    <div className="min-h-screen bg-gray-50">
      <EmployeeNavigation />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
                <Bell className="h-8 w-8 text-blue-600" />
                Announcements
              </h1>
              <p className="text-gray-600 mt-2">Stay updated with company news and important information</p>
            </div>
            {unreadCount > 0 && (
              <Badge variant="destructive" className="text-sm">
                {unreadCount} unread
              </Badge>
            )}
          </div>
        </div>

        {/* Announcements List */}
        {fetchError && (
          <Card className="mb-4 border-red-200 bg-red-50">
            <CardContent className="p-4 text-sm text-red-700">{fetchError}</CardContent>
          </Card>
        )}
        <div className="space-y-4">
          {fetching ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-gray-500">
                Loading announcements...
              </CardContent>
            </Card>
          ) : announcements.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-gray-500">
                No announcements published for your property yet.
              </CardContent>
            </Card>
          ) : (
            announcements.map((announcement) => (
            <Card
              key={announcement.id}
              className={`cursor-pointer transition-all hover:shadow-md border-l-4 ${getAnnouncementColor(announcement.type)} ${
                !announcement.isRead ? "ring-2 ring-blue-200" : ""
              }`}
              onClick={() => handleAnnouncementClick(announcement)}
            >
              <CardContent className="p-6">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4 flex-1">
                    {getAnnouncementIcon(announcement.type)}
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <h3 className={`font-semibold ${!announcement.isRead ? "text-gray-900" : "text-gray-700"}`}>
                          {announcement.title}
                        </h3>
                        {!announcement.isRead && <div className="w-2 h-2 bg-blue-600 rounded-full"></div>}
                      </div>
                      <p className="text-gray-600 text-sm mb-3 line-clamp-2">{announcement.content}</p>
                      <div className="flex items-center gap-4 text-xs text-gray-500">
                        <div className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDate(announcement.createdAt)}
                        </div>
                        <div>
                          By {announcement.author} • {announcement.authorRole}
                        </div>
                        {announcement.readBy && (
                          <div className="flex items-center gap-1">
                            <Eye className="h-3 w-3" />
                            {announcement.readBy.length} read
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 ml-4">
                    {announcement.requiresResponse && (
                      <Badge variant="outline" className="text-xs">
                        Response Required
                      </Badge>
                    )}
                    {announcement.responses && announcement.responses.length > 0 && (
                      <div className="flex items-center gap-1 text-xs text-gray-500">
                        <MessageSquare className="h-3 w-3" />
                        {announcement.responses.length}
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )))}
        </div>

        {/* Announcement Details Dialog */}
        <Dialog open={showAnnouncementDialog} onOpenChange={setShowAnnouncementDialog}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {selectedAnnouncement && getAnnouncementIcon(selectedAnnouncement.type)}
                {selectedAnnouncement?.title}
              </DialogTitle>
              <DialogDescription>
                By {selectedAnnouncement?.author} • {selectedAnnouncement?.authorRole} •{" "}
                {selectedAnnouncement && formatDate(selectedAnnouncement.createdAt)}
              </DialogDescription>
            </DialogHeader>

            {selectedAnnouncement && (
              <div className="space-y-6">
                {/* Content */}
                <div>
                  <p className="text-gray-700 leading-relaxed">{selectedAnnouncement.content}</p>
                </div>

                {/* Read Status */}
                {selectedAnnouncement.readBy && (
                  <div className="bg-gray-50 p-4 rounded-lg">
                    <div className="flex items-center gap-2 mb-2">
                      <Users className="h-4 w-4 text-gray-600" />
                      <span className="text-sm font-medium text-gray-700">
                        Read by {selectedAnnouncement.readBy.length} employees
                      </span>
                    </div>
                  </div>
                )}

                {/* Existing Responses */}
                {selectedAnnouncement.responses && selectedAnnouncement.responses.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-gray-900 mb-3">Responses</h4>
                    <div className="space-y-3">
                      {selectedAnnouncement.responses.map((response) => (
                        <div key={response.id} className="bg-gray-50 p-4 rounded-lg">
                          <div className="flex items-start gap-3">
                            <Avatar className="h-8 w-8">
                              <AvatarFallback className="text-xs">
                                {response.employeeName
                                  .split(" ")
                                  .map((n) => n[0])
                                  .join("")}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="font-medium text-sm">{response.employeeName}</span>
                                <span className="text-xs text-gray-500">{formatDate(response.createdAt)}</span>
                              </div>
                              <p className="text-sm text-gray-700">{response.content}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Response Form */}
                {selectedAnnouncement.requiresResponse && (
                  <div className="border-t pt-4">
                    <h4 className="font-semibold text-gray-900 mb-3">Your Response</h4>
                    <div className="space-y-3">
                      <Textarea
                        placeholder="Type your response here..."
                        value={responseText}
                        onChange={(e) => setResponseText(e.target.value)}
                        rows={3}
                      />
                      <div className="flex justify-end">
                        <Button
                          onClick={handleSubmitResponse}
                          disabled={!responseText.trim()}
                          className="flex items-center gap-2"
                        >
                          <Send className="h-4 w-4" />
                          Send Response
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
