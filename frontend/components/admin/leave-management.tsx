"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { 
  ArrowLeft, 
  Building2,
  RefreshCw, 
  CheckCircle, 
  XCircle, 
  Clock, 
  AlertCircle,
  Calendar,
  User,
  Filter,
  Search
} from "lucide-react"
import { adminEmployeesApi, adminLeaveApi, type Employee, type LeaveRequest } from "@/lib/api"
import { getDepartmentBadgeClass } from "@/lib/rbac"
import { toast } from "sonner"

interface AdminLeaveManagementProps {
  embedded?: boolean
  onStatusUpdated?: () => void
}

export default function AdminLeaveManagement({
  embedded = false,
  onStatusUpdated,
}: AdminLeaveManagementProps = {}) {
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([])
  const [allLeaveRequests, setAllLeaveRequests] = useState<LeaveRequest[]>([])
  const [employeeByKey, setEmployeeByKey] = useState<Map<string, Employee>>(new Map())
  const [loading, setLoading] = useState(false)
  const [filterStatus, setFilterStatus] = useState<string>("all")
  const [searchTerm, setSearchTerm] = useState("")

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      setLoading(true)
      
      // Load all requests plus active staff roster so department & job title display cleanly
      const [allRequestsResponse, roster] = await Promise.all([
        adminLeaveApi.getAllLeaveRequests(),
        adminEmployeesApi.getAllEmployees().catch(() => [] as Employee[]),
      ])
      const items = allRequestsResponse.content ?? []
      const map = new Map<string, Employee>()
      for (const emp of Array.isArray(roster) ? roster : []) {
        if (emp.employeePublicId) map.set(emp.employeePublicId, emp)
        if (emp.email) map.set(emp.email.toLowerCase(), emp)
      }
      setEmployeeByKey(map)
      setAllLeaveRequests(items)
      setLeaveRequests(items)
      
    } catch (error) {
      console.error("Error loading leave requests:", error)
      toast.error("Failed to load leave requests")
    } finally {
      setLoading(false)
    }
  }

  const resolveEmployeeMeta = (request: LeaveRequest) => {
    const emailCandidate = (request.employeeEmail || request.employee?.email || "").toLowerCase()
    const matched =
      (request.employeePublicId ? employeeByKey.get(request.employeePublicId) : undefined) ??
      (emailCandidate ? employeeByKey.get(emailCandidate) : undefined)
    const nestedName = `${request.employee?.firstName ?? ""} ${request.employee?.lastName ?? ""}`.trim()
    const rosterName = matched ? `${matched.firstName ?? ""} ${matched.lastName ?? ""}`.trim() : ""
    const fullName = request.employeeName?.trim() || rosterName || nestedName || "Unknown Employee"
    const email = request.employeeEmail?.trim() || matched?.email || request.employee?.email || ""
    const department = matched?.department ? matched.department.replace(/_/g, " ") : ""
    const jobTitle = matched?.jobTitle || ""
    return { fullName, email, department, jobTitle }
  }

  const handleApproveLeaveRequest = async (requestPublicId: string) => {
    try {
      await adminLeaveApi.approveLeaveRequest(requestPublicId)
      toast.success("Leave request approved successfully")
      await loadData()
      onStatusUpdated?.()
    } catch (error: any) {
      console.error("Error approving leave request:", error)
      if (error.status === 401 || error.status === 403) {
        toast.error("Session expired. Please log in again.")
        setTimeout(() => {
          window.location.href = "/login"
        }, 2000)
      } else {
        toast.error(error?.detail || error?.message || "Failed to approve leave request")
      }
    }
  }

  const handleRejectLeaveRequest = async (requestPublicId: string) => {
    try {
      await adminLeaveApi.rejectLeaveRequest(requestPublicId)
      toast.success("Leave request rejected successfully")
      await loadData()
      onStatusUpdated?.()
    } catch (error: any) {
      console.error("Error rejecting leave request:", error)
      if (error.status === 401 || error.status === 403) {
        toast.error("Session expired. Please log in again.")
        setTimeout(() => {
          window.location.href = "/login"
        }, 2000)
      } else {
        toast.error(error?.detail || error?.message || "Failed to reject leave request")
      }
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return <Badge variant="outline" className="border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300"><Clock className="h-3 w-3 mr-1" />Pending</Badge>
      case "APPROVED":
        return <Badge variant="outline" className="border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"><CheckCircle className="h-3 w-3 mr-1" />Approved</Badge>
      case "REJECTED":
        return <Badge variant="outline" className="border-rose-500/45 bg-rose-500/15 text-rose-700 dark:text-rose-300"><XCircle className="h-3 w-3 mr-1" />Rejected</Badge>
      default:
        return <Badge variant="outline">{status}</Badge>
    }
  }

  const filteredRequests = leaveRequests.filter(request => {
    const matchesStatus = filterStatus === "all" || request.status === filterStatus
    if (searchTerm.trim() === "") return matchesStatus
    const needle = searchTerm.trim().toLowerCase()
    const meta = resolveEmployeeMeta(request)
    const matchesSearch =
      meta.fullName.toLowerCase().includes(needle) ||
      meta.email.toLowerCase().includes(needle) ||
      meta.department.toLowerCase().includes(needle) ||
      meta.jobTitle.toLowerCase().includes(needle) ||
      (request.reason ?? "").toLowerCase().includes(needle)
    return matchesStatus && matchesSearch
  })

  return (
    <div className="space-y-6">
      {!embedded && (
        <div>
          <h1 className="text-3xl font-bold text-foreground">Leave Management</h1>
          <p className="text-muted-foreground">Manage employee leave requests and approvals</p>
        </div>
      )}

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Requests</CardTitle>
            <AlertCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{allLeaveRequests.length}</div>
            <p className="text-xs text-muted-foreground">All time requests</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Clock className="h-4 w-4 text-yellow-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {allLeaveRequests.filter(r => r.status === "PENDING").length}
            </div>
            <p className="text-xs text-muted-foreground">Awaiting approval</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Approved</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {allLeaveRequests.filter(r => r.status === "APPROVED").length}
            </div>
            <p className="text-xs text-muted-foreground">Approved requests</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Rejected</CardTitle>
            <XCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {allLeaveRequests.filter(r => r.status === "REJECTED").length}
            </div>
            <p className="text-xs text-muted-foreground">Rejected requests</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters and Search */}
      <Card>
        <CardHeader>
          <CardTitle>Leave Requests</CardTitle>
          <CardDescription>Manage and review employee leave requests</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-4 mb-6">
            <div className="flex-1">
              <Label htmlFor="search">Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                <Input
                  id="search"
                  placeholder="Search by employee name or email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            <div className="sm:w-48">
              <Label htmlFor="status-filter">Status</Label>
              <select
                id="status-filter"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-md focus:outline-none focus:ring-2 focus:ring-ring/30"
              >
                <option value="all">All Status</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
          </div>

          {/* Leave Requests List */}
          {loading ? (
            <div className="text-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
              <p className="mt-2 text-muted-foreground">Loading leave requests...</p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="text-center py-8">
              <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">No leave requests found</h3>
              <p className="text-muted-foreground">
                {searchTerm || filterStatus !== "all" 
                  ? "Try adjusting your search or filter criteria"
                  : "No leave requests have been submitted yet"
                }
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRequests.map((request) => {
                const meta = resolveEmployeeMeta(request)
                return (
                <Card key={request.publicId ?? request.id} className="p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5 mb-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <User className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="font-semibold text-foreground">{meta.fullName}</span>
                          {meta.email && (
                            <span className="text-xs text-muted-foreground">({meta.email})</span>
                          )}
                        </div>
                        {meta.department && (
                          <Badge
                            variant="outline"
                            className={`${getDepartmentBadgeClass(meta.department)} inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wide`}
                          >
                            <Building2 className="h-3 w-3" />
                            {meta.department}
                          </Badge>
                        )}
                        {getStatusBadge(request.status)}
                      </div>
                      {meta.jobTitle && (
                        <p className="mb-2 text-xs text-muted-foreground">{meta.jobTitle}</p>
                      )}
                      
                      <div className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <Calendar className="h-4 w-4" />
                          <span>From: {new Date(request.fromDate || request.startDate).toLocaleDateString()}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Calendar className="h-4 w-4" />
                          <span>To: {new Date(request.toDate || request.endDate).toLocaleDateString()}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Clock className="h-4 w-4" />
                          <span>
                            {Math.ceil((new Date(request.toDate || request.endDate).getTime() - new Date(request.fromDate || request.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1} days
                          </span>
                        </div>
                      </div>
                      
                      {request.reason && (
                        <div className="mt-2">
                          <p className="text-sm text-muted-foreground">
                            <strong>Reason:</strong> {request.reason}
                          </p>
                        </div>
                      )}
                    </div>
                    
                    {request.status === "PENDING" && (
                      <div className="flex gap-2 shrink-0">
                        <Button
                          size="sm"
                          onClick={() => handleApproveLeaveRequest(request.publicId)}
                          className="bg-green-600 hover:bg-green-700"
                        >
                          <CheckCircle className="h-4 w-4 mr-1" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleRejectLeaveRequest(request.publicId)}
                        >
                          <XCircle className="h-4 w-4 mr-1" />
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
