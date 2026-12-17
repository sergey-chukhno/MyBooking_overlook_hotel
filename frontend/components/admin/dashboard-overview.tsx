"use client"

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { 
  DollarSign, 
  Users, 
  Building2, 
  TrendingUp,
  Calendar,
  MessageSquare,
  UserCheck,
  AlertCircle
} from 'lucide-react'
import { COMPONENT_TEMPLATES } from '@/lib/style-constants'
import { apiClient, API_ENDPOINTS, adminApi, loyaltyApi, feedbackApi, authApi, PaginatedResponse } from '@/lib/api'

interface DashboardStats {
  revenue: {
    today: number
    monthly: number
    trend: number
  }
  occupancy: {
    rate: number
    occupied: number
    total: number
  }
  users: {
    total: number
    clients: number
    employees: number
    admins: number
  }
  system: {
    recentBookings: number
    pendingTasks: number
    feedbackCount: number
    alerts: number
  }
}

export function DashboardOverview() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchDashboardStats()
  }, [])

  const fetchDashboardStats = async () => {
    try {
      setLoading(true)
      setError(null)

      const failedSources: string[] = []
      const [reservationsData, roomsData, eventsData, loyaltyData, feedbackData, usersData] = await Promise.all([
        apiClient.get<PaginatedResponse<any>>('/admin/reservations?page=0&size=1000')
          .catch(() => { failedSources.push('reservations'); return { content: [] } }),
        apiClient.get<PaginatedResponse<any>>('/rooms?page=0&size=1000')
          .catch(() => { failedSources.push('rooms'); return { content: [] } }),
        adminApi.getAllEvents()
          .catch(() => { failedSources.push('events'); return { content: [] } }),
        loyaltyApi.getAllAccounts()
          .catch(() => { failedSources.push('loyalty'); return { content: [] } }),
        feedbackApi.getAllFeedbacks()
          .catch(() => { failedSources.push('feedback'); return { content: [] } }),
        authApi.getAllUsers()
          .catch(() => { failedSources.push('users'); return [] })
      ])

      if (failedSources.length === 6) {
        setError('Unable to reach backend dashboard APIs. Please refresh or check your permissions.')
        setStats(null)
        return
      }

      // Calculate real metrics from backend data (zero mock fallbacks)
      const reservations = reservationsData?.content || []
      const rooms = roomsData?.content || []
      const events = eventsData?.content || []
      const feedbacks = feedbackData?.content || []
      const allUsers = Array.isArray(usersData) ? usersData : []

      // 1. REVENUE CALCULATION from real reservations & events
      const confirmedReservations = reservations.filter((r: any) => r.status === 'CONFIRMED')
      const totalRevenue = confirmedReservations.reduce((sum: number, r: any) => sum + (parseFloat(r.totalPrice) || 0), 0)
      const eventRevenue = events.reduce((sum: number, event: any) => sum + (parseFloat(event.price) || 0), 0)
      const totalCombinedRevenue = totalRevenue + eventRevenue

      const today = new Date().toISOString().split('T')[0]
      const todayRevenue = confirmedReservations
        .filter((r: any) => r.checkIn === today)
        .reduce((sum: number, r: any) => sum + (parseFloat(r.totalPrice) || 0), 0)

      // 2. OCCUPANCY CALCULATION from real rooms and reservations
      const totalRooms = rooms.length
      const currentDate = new Date()
      
      // Method 1: Count rooms with OCCUPIED status
      const occupiedRoomsByStatus = rooms.filter((room: any) => room.status === 'OCCUPIED').length
      
      // Method 2: Count reservations currently active (check-in ≤ today ≤ check-out)
      const currentlyActiveReservations = confirmedReservations.filter((r: any) => {
        const checkIn = new Date(r.checkIn)
        const checkOut = new Date(r.checkOut)
        return checkIn <= currentDate && checkOut >= currentDate
      }).length
      
      // Use the higher of the two methods for more accurate occupancy
      const occupiedRooms = Math.max(occupiedRoomsByStatus, currentlyActiveReservations)
      const occupancyRate = totalRooms > 0 ? (occupiedRooms / totalRooms) * 100 : 0
      
      console.log('Occupancy Debug:', {
        totalRooms,
        occupiedRoomsByStatus,
        currentlyActiveReservations,
        occupiedRooms,
        occupancyRate,
        roomStatuses: rooms.map((r: any) => ({ id: r.id, status: r.status }))
      })

      // 3. USER METRICS from real user data
      const totalUsers = allUsers.length
      const clients = allUsers.filter((user: any) => user.role === 'CLIENT').length
      const employees = allUsers.filter((user: any) =>
        ['EMPLOYEE', 'HOUSEKEEPING', 'MAINTENANCE', 'FRONT_DESK', 'EVENT_COORDINATOR', 'REVENUE_MANAGER'].includes(user.role)
      ).length
      const admins = allUsers.filter((user: any) =>
        ['ADMIN', 'SUPER_ADMIN', 'PROPERTY_MANAGER', 'AUDITOR'].includes(user.role)
      ).length

      // 4. SYSTEM METRICS from real data
      const recentBookings = reservations.filter((r: any) => {
        const createdAt = new Date(r.createdAt)
        const weekAgo = new Date()
        weekAgo.setDate(weekAgo.getDate() - 7)
        return createdAt >= weekAgo
      }).length

      const pendingFeedback = feedbacks.filter((f: any) => !f.replies || f.replies.length === 0).length

      const dashboardStats: DashboardStats = {
        revenue: {
          today: todayRevenue,
          monthly: totalCombinedRevenue,
          trend: 0
        },
        occupancy: {
          rate: occupancyRate,
          occupied: occupiedRooms,
          total: totalRooms
        },
        users: {
          total: totalUsers,
          clients: clients,
          employees: employees,
          admins: admins
        },
        system: {
          recentBookings: recentBookings,
          pendingTasks: 0,
          feedbackCount: pendingFeedback,
          alerts: failedSources.length
        }
      }

      setStats(dashboardStats)
    } catch {
      setError('Failed to load dashboard data from backend')
      setStats(null)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {[...Array(4)].map((_, i) => (
          <Card key={i} className="animate-pulse">
            <CardHeader className="pb-2">
              <div className="h-4 bg-muted rounded w-1/2"></div>
            </CardHeader>
            <CardContent>
              <div className="h-8 bg-muted rounded w-3/4 mb-2"></div>
              <div className="h-3 bg-muted rounded w-1/2"></div>
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  if (error && !stats) {
    return (
      <div className="text-center py-8">
        <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
        <p className="text-muted-foreground">{error}</p>
        <button 
          onClick={fetchDashboardStats}
          className="mt-4 text-primary hover:underline"
        >
          Try again
        </button>
      </div>
    )
  }

  if (!stats) return null

  return (
    <div className="space-y-6">
      {/* Main Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Revenue Card */}
        <Card className={COMPONENT_TEMPLATES.cardHover}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-primary">Revenue</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${stats.revenue.today.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">
              Total Revenue • <span className="text-green-600">+{stats.revenue.trend}%</span> from last month
            </p>
          </CardContent>
        </Card>

        {/* Occupancy Card */}
        <Card className={COMPONENT_TEMPLATES.cardHover}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-primary">Occupancy</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.occupancy.rate.toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground">
              {stats.occupancy.occupied} of {stats.occupancy.total} rooms occupied
            </p>
          </CardContent>
        </Card>

        {/* Users Card */}
        <Card className={COMPONENT_TEMPLATES.cardHover}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-primary">Users</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.users.total}</div>
            <p className="text-xs text-muted-foreground">
              {stats.users.clients} clients, {stats.users.employees} employees
            </p>
          </CardContent>
        </Card>

        {/* System Health Card */}
        <Card className={COMPONENT_TEMPLATES.cardHover}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-primary">System</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.system.recentBookings}</div>
            <p className="text-xs text-muted-foreground">
              Recent bookings • {stats.system.pendingTasks} pending tasks
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Quick Stats Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-primary">Recent Activity</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <div className="flex items-center space-x-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm">{stats.system.recentBookings} new bookings today</span>
              </div>
              <div className="flex items-center space-x-2">
                <MessageSquare className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm">{stats.system.feedbackCount} feedback items</span>
              </div>
              <div className="flex items-center space-x-2">
                <UserCheck className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm">{stats.system.pendingTasks} pending tasks</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-primary">Room Status</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-sm">Available</span>
                <Badge variant="default">{stats.occupancy.total - stats.occupancy.occupied}</Badge>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm">Occupied</span>
                <Badge variant="secondary">{stats.occupancy.occupied}</Badge>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm">Total</span>
                <Badge variant="outline">{stats.occupancy.total}</Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-primary">Alerts</CardTitle>
          </CardHeader>
          <CardContent>
            {stats.system.alerts > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center space-x-2 text-red-600">
                  <AlertCircle className="h-4 w-4" />
                  <span className="text-sm">{stats.system.alerts} system alerts</span>
                </div>
              </div>
            ) : (
              <div className="text-sm text-green-600">All systems operational</div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
