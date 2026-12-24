"use client"

import { useState, useEffect } from "react"
import { toast } from "sonner"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Calendar,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Plus,
  Filter,
  Search,
  RefreshCw,
} from "lucide-react"
import { BentoKpiCard, StatusBadge } from "@/components/ds"
import { employeeApi, EmployeeLeaveRequest, CreateLeaveRequestRequest } from "@/lib/api"

interface LeaveRequestFormData {
  fromDate: string
  toDate: string
  reason: string
}

export default function EmployeeLeaveRequests() {
  const [leaveRequests, setLeaveRequests] = useState<EmployeeLeaveRequest[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [filterStatus, setFilterStatus] = useState<string>("all")
  const [searchTerm, setSearchTerm] = useState("")

  const [formData, setFormData] = useState<LeaveRequestFormData>({
    fromDate: "",
    toDate: "",
    reason: "",
  })

  useEffect(() => {
    void fetchLeaveRequests()
  }, [])

  const fetchLeaveRequests = async () => {
    try {
      setIsLoading(true)
      setError(null)
      const response = await employeeApi.getLeaveRequests()
      setLeaveRequests(response.content ?? [])
    } catch (err) {
      console.error("Error fetching leave requests:", err)
      setError("Failed to load leave requests. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleCreateLeaveRequest = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.fromDate || !formData.toDate || !formData.reason.trim()) {
      setError("Please fill in all fields")
      return
    }

    if (new Date(formData.fromDate) > new Date(formData.toDate)) {
      setError("End date must be after start date")
      return
    }

    try {
      setIsSubmitting(true)
      setError(null)

      const request: CreateLeaveRequestRequest = {
        fromDate: formData.fromDate,
        toDate: formData.toDate,
        reason: formData.reason.trim(),
      }

      await employeeApi.createLeaveRequest(request)
      toast.success("Leave request submitted for manager approval")

      setFormData({ fromDate: "", toDate: "", reason: "" })
      setShowCreateDialog(false)
      await fetchLeaveRequests()
    } catch (err) {
      console.error("Error creating leave request:", err)
      setError("Failed to create leave request. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
  }

  const calculateDays = (fromDate: string, toDate: string) => {
    const start = new Date(fromDate)
    const end = new Date(toDate)
    const diffTime = Math.abs(end.getTime() - start.getTime())
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1
  }

  const pendingCount = leaveRequests.filter((r) => r.status === "PENDING").length
  const approvedCount = leaveRequests.filter((r) => r.status === "APPROVED").length
  const rejectedCount = leaveRequests.filter((r) => r.status === "REJECTED").length

  const filteredRequests = leaveRequests.filter((request) => {
    const matchesStatus = filterStatus === "all" || request.status === filterStatus
    const matchesSearch =
      searchTerm === "" ||
      request.reason.toLowerCase().includes(searchTerm.toLowerCase()) ||
      request.fromDate.includes(searchTerm) ||
      request.toDate.includes(searchTerm)
    return matchesStatus && matchesSearch
  })

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="ds-fade-up grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BentoKpiCard
          label="TOTAL REQUESTS"
          value={leaveRequests.length}
          accent="default"
          loading={isLoading}
          icon={<Calendar className="h-4 w-4" />}
        />
        <BentoKpiCard
          label="PENDING"
          value={pendingCount}
          accent="amber"
          loading={isLoading}
          icon={<Clock className="h-4 w-4" />}
        />
        <BentoKpiCard
          label="APPROVED"
          value={approvedCount}
          accent="emerald"
          loading={isLoading}
          icon={<CheckCircle className="h-4 w-4" />}
        />
        <BentoKpiCard
          label="REJECTED"
          value={rejectedCount}
          accent="rose"
          loading={isLoading}
          icon={<XCircle className="h-4 w-4" />}
        />
      </div>

      {/* Filters + New Request Action */}
      <div className="ds-3d-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="ds-3d-recessed h-9 rounded-xl px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              <option value="all">All Status</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>

          <div className="relative min-w-[200px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search leave requests..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 pl-9"
            />
          </div>
        </div>

        <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
          <DialogTrigger asChild>
            <button
              type="button"
              className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              Request Leave
            </button>
          </DialogTrigger>
          <DialogContent className="max-w-md border-border bg-card text-foreground">
            <DialogHeader>
              <DialogTitle className="font-display">Create Leave Request</DialogTitle>
              <DialogDescription className="text-muted-foreground">
                Submit a new leave request for your Property Manager to review.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleCreateLeaveRequest} className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="fromDate">From Date</Label>
                  <Input
                    id="fromDate"
                    type="date"
                    value={formData.fromDate}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, fromDate: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="toDate">To Date</Label>
                  <Input
                    id="toDate"
                    type="date"
                    value={formData.toDate}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, toDate: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="reason">Reason</Label>
                <Textarea
                  id="reason"
                  placeholder="Please provide a reason for your leave request..."
                  value={formData.reason}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  rows={3}
                  required
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateDialog(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="ds-3d-copper-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    "Submit Request"
                  )}
                </button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Leave Requests List */}
      {isLoading ? (
        <div className="ds-3d-card flex flex-col items-center justify-center rounded-[20px] py-12">
          <div className="mb-3 h-7 w-7 animate-spin rounded-full border-b-2 border-[#E08E45]" />
          <p className="text-xs text-muted-foreground">Loading leave requests...</p>
        </div>
      ) : error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : filteredRequests.length === 0 ? (
        <div className="ds-3d-card flex flex-col items-center justify-center rounded-[20px] py-12 text-center">
          <Calendar className="mb-3 h-10 w-10 text-muted-foreground opacity-60" />
          <p className="text-sm font-medium text-foreground">No leave requests found</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {searchTerm || filterStatus !== "all"
              ? "Try adjusting your search or filter criteria"
              : "Click Request Leave to submit your first absence request."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((request) => (
            <Card key={request.publicId ?? request.id} className="ds-3d-card rounded-[20px] border-border/70">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-base font-semibold text-foreground">
                        {formatDate(request.fromDate)} – {formatDate(request.toDate)}
                      </h3>
                      <StatusBadge status={request.status} />
                    </div>

                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        <strong className="text-foreground">Duration:</strong>{" "}
                        {calculateDays(request.fromDate, request.toDate)} days
                      </span>
                      <span>
                        <strong className="text-foreground">Submitted:</strong>{" "}
                        {formatDate(request.createdAt)}
                      </span>
                      <span>
                        <strong className="text-foreground">Employee:</strong>{" "}
                        {request.employeeName}
                      </span>
                    </div>

                    <div className="pt-1">
                      <p className="text-xs text-muted-foreground">
                        <strong className="text-foreground">Reason:</strong> {request.reason}
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
