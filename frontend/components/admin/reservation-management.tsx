"use client"

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { 
  Calendar, 
  Download,
  Search, 
  Filter, 
  Plus,
  Edit,
  Trash2,
  User,
  Bed,
  DollarSign,
  Clock,
  CheckCircle,
  XCircle
} from 'lucide-react'
import { AdminLayout } from '@/components/admin/admin-layout'
import { useAuth } from '@/components/auth-provider'
import { COMPONENT_TEMPLATES } from '@/lib/style-constants'
import { apiClient, API_ENDPOINTS, Reservation, UpdateReservationRequest } from '@/lib/api'
import { downloadCsvFile } from '@/lib/csv-export'
import { canManageReservations } from '@/lib/rbac'

function formatReservationRef(reservation: Reservation): string {
  const raw = String(reservation.publicId ?? reservation.id ?? '').replace(/-/g, '')
  return raw ? raw.slice(0, 8).toUpperCase() : '—'
}

export function ReservationManagement() {
  const { user: currentUser } = useAuth()
  const canWriteReservations = canManageReservations(currentUser?.role)
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [selectedDateRange, setSelectedDateRange] = useState<string>('all')
  const [showEditForm, setShowEditForm] = useState(false)
  const [editing, setEditing] = useState(false)
  const [selectedReservation, setSelectedReservation] = useState<Reservation | null>(null)
  const [editFormData, setEditFormData] = useState({
    checkIn: '',
    checkOut: '',
    numberOfGuests: 1
  })

  useEffect(() => {
    fetchReservations()
  }, [])

  const fetchReservations = async () => {
    try {
      setLoading(true)
      const response = await apiClient.get<any>(API_ENDPOINTS.ADMIN_RESERVATIONS.ALL)
      
      // Handle paginated response from Spring Boot
      const reservationsData = response.content || response
      setReservations(Array.isArray(reservationsData) ? reservationsData : [])
    } catch (error) {
      console.error('Failed to fetch reservations:', error)
      setReservations([])
    } finally {
      setLoading(false)
    }
  }

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case 'CONFIRMED':
        return 'default'
      case 'CANCELLED':
        return 'destructive'
      default:
        return 'outline'
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'CONFIRMED':
        return <CheckCircle className="h-4 w-4 text-green-600" />
      case 'CANCELLED':
        return <XCircle className="h-4 w-4 text-red-600" />
      default:
        return <Clock className="h-4 w-4 text-gray-600" />
    }
  }

  const handleEditReservation = (reservationPublicId: string) => {
    const reservation = reservations.find(r => r.publicId === reservationPublicId)
    if (reservation) {
      setEditFormData({
        checkIn: reservation.checkIn,
        checkOut: reservation.checkOut,
        numberOfGuests: reservation.numberOfGuests
      })
      setSelectedReservation(reservation)
      setShowEditForm(true)
    }
  }

  const handleDeleteReservation = async (reservationPublicId: string) => {
    const reservation = reservations.find(r => r.publicId === reservationPublicId)
    if (!reservation) return

    const confirmMessage = `Are you sure you want to cancel reservation #${reservation.publicId}?\n\nThis will cancel the reservation and mark it as CANCELLED.`
    
    if (!confirm(confirmMessage)) {
      return
    }

    try {
      await apiClient.delete(API_ENDPOINTS.ADMIN_RESERVATIONS.DELETE(reservationPublicId))
      alert(`Reservation #${reservation.publicId} has been cancelled successfully!`)
      fetchReservations()
    } catch (error: any) {
      console.error('Failed to cancel reservation:', error)
      const errorMessage = error?.message || 'Network error occurred'
      alert(`Failed to cancel reservation: ${errorMessage}`)
    }
  }

  const handleUpdateReservation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (editing || !selectedReservation) return

    try {
      setEditing(true)

      // Validate dates are in the future
      const today = new Date()
      const checkInDate = new Date(editFormData.checkIn)
      const checkOutDate = new Date(editFormData.checkOut)
      
      if (checkInDate <= today) {
        alert('Check-in date must be in the future')
        return
      }
      
      if (checkOutDate <= checkInDate) {
        alert('Check-out date must be after check-in date')
        return
      }

      // Update the reservation with only the fields the backend expects
      await apiClient.put(API_ENDPOINTS.ADMIN_RESERVATIONS.UPDATE(selectedReservation.publicId), editFormData)

      // Reset form and close modal
      setEditFormData({
        checkIn: '',
        checkOut: '',
        numberOfGuests: 1
      })
      setShowEditForm(false)
      setSelectedReservation(null)

      // Refresh reservation list
      fetchReservations()

      alert('Reservation updated successfully!')
    } catch (error: any) {
      console.error('Failed to update reservation:', error)
      const errorMessage = error?.response?.data?.message || error?.message || 'Unknown error'
      alert(`Failed to update reservation: ${errorMessage}`)
    } finally {
      setEditing(false)
    }
  }

  const handleEditFormChange = (field: string, value: string | number) => {
    setEditFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const filteredReservations = reservations.filter(reservation => {
    const matchesSearch = reservation.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         reservation.clientEmail.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         reservation.roomNumber.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesStatus = selectedStatus === 'all' || reservation.status === selectedStatus
    return matchesSearch && matchesStatus
  })

  const handleExportReservationsCsv = () => {
    if (filteredReservations.length === 0) {
      toast.info('No reservations available to export')
      return
    }
    const headers = [
      'Reference',
      'Guest',
      'Email',
      'Room',
      'Suite Type',
      'Check-In',
      'Check-Out',
      'Guests',
      'Total',
      'Currency',
      'Status',
    ]
    const rows = filteredReservations.map((r) => [
      formatReservationRef(r),
      r.clientName,
      r.clientEmail,
      r.roomNumber,
      r.roomType,
      r.checkIn,
      r.checkOut,
      r.numberOfGuests,
      r.totalPrice,
      r.currency,
      r.status,
    ])
    downloadCsvFile('mybooking-reservations-ledger.csv', headers, rows)
    toast.success(`Exported ${filteredReservations.length} reservations to CSV`)
  }

  const headerActions = (
    <button
      type="button"
      onClick={handleExportReservationsCsv}
      className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
    >
      <Download className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">Export CSV</span>
    </button>
  )

  const layoutSubtitle = canWriteReservations
    ? 'Manage hotel reservations and bookings'
    : 'Read-only inspection of hotel reservations and bookings'

  if (loading) {
    return (
      <AdminLayout
        title="Reservation Management"
        subtitle={layoutSubtitle}
        headerActions={headerActions}
      >
        <div className="flex items-center justify-center py-12">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">Loading reservations...</p>
          </div>
        </div>
      </AdminLayout>
    )
  }

  return (
    <AdminLayout
      title="Reservation Management"
      subtitle={layoutSubtitle}
      headerActions={headerActions}
    >
    <div className="space-y-6">

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                <Input
                  placeholder="Search by client name, email, or room number..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            <div className="flex gap-4">
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="px-3 py-2 border rounded-md"
              >
                <option value="all">All Status</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              <Button variant="outline">
                <Filter className="h-4 w-4 mr-2" />
                Filter
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Reservations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredReservations.map((reservation) => (
          <Card key={reservation.publicId ?? reservation.id} className={COMPONENT_TEMPLATES.cardHover}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="h-10 w-10 rounded-full bg-primary flex items-center justify-center">
                    <Calendar className="h-5 w-5 text-primary-foreground" />
                  </div>
                  <div>
                    <CardTitle className="text-lg">Reservation #{formatReservationRef(reservation)}</CardTitle>
                    <p className="text-sm text-muted-foreground">{reservation.clientName}</p>
                  </div>
                </div>
                <Badge variant={getStatusBadgeVariant(reservation.status)}>
                  {reservation.status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Room:</span>
                  <span className="text-sm font-medium">{reservation.roomNumber} ({reservation.roomType})</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Check-in:</span>
                  <span className="text-sm">{new Date(reservation.checkIn).toLocaleDateString()}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Check-out:</span>
                  <span className="text-sm">{new Date(reservation.checkOut).toLocaleDateString()}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Guests:</span>
                  <span className="text-sm">{reservation.numberOfGuests}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Total:</span>
                  <span className="text-sm font-medium">{reservation.totalPrice} {reservation.currency}</span>
                </div>
                {reservation.pointsUsed && reservation.pointsUsed > 0 && (
                  <div className="flex items-center space-x-2">
                    <span className="text-sm text-muted-foreground">Points Used:</span>
                    <span className="text-sm">{reservation.pointsUsed}</span>
                  </div>
                )}
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Status:</span>
                  <div className="flex items-center space-x-1">
                    {getStatusIcon(reservation.status)}
                    <span className="text-sm capitalize">{reservation.status.toLowerCase()}</span>
                  </div>
                </div>
              </div>
              {canWriteReservations && (
                <div className="flex gap-2 mt-4">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="flex-1"
                    onClick={() => handleEditReservation(reservation.publicId)}
                  >
                    <Edit className="h-4 w-4 mr-2" />
                    Edit
                  </Button>
                  {reservation.status !== 'CANCELLED' && (
                    <Button 
                      variant="outline"
                      size="sm" 
                      className="flex-1"
                      onClick={() => handleDeleteReservation(reservation.publicId)}
                    >
                      <XCircle className="h-4 w-4 mr-2" />
                      Cancel
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Empty State */}
      {filteredReservations.length === 0 && (
        <Card>
          <CardContent className="text-center py-8">
            <Calendar className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">No reservations found</h3>
            <p className="text-muted-foreground">
              {searchTerm || selectedStatus !== 'all' 
                ? 'Try adjusting your search or filter criteria'
                : 'No reservations have been created yet'
              }
            </p>
          </CardContent>
        </Card>
      )}

      {/* Edit Reservation Form Modal */}
      {canWriteReservations && showEditForm && selectedReservation && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md mx-4">
            <CardHeader>
              <CardTitle>Edit Reservation #{formatReservationRef(selectedReservation)}</CardTitle>
              <p className="text-sm text-muted-foreground">
                Note: To change reservation status, use the Cancel button instead.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUpdateReservation} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium">Check-in Date</label>
                    <Input
                      type="date"
                      value={editFormData.checkIn}
                      onChange={(e) => handleEditFormChange('checkIn', e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Check-out Date</label>
                    <Input
                      type="date"
                      value={editFormData.checkOut}
                      onChange={(e) => handleEditFormChange('checkOut', e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-sm font-medium">Number of Guests</label>
                  <Input
                    type="number"
                    min="1"
                    max="10"
                    value={editFormData.numberOfGuests}
                    onChange={(e) => handleEditFormChange('numberOfGuests', parseInt(e.target.value))}
                    required
                  />
                </div>


                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowEditForm(false)
                      setSelectedReservation(null)
                    }}
                    className="flex-1"
                    disabled={editing}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="flex-1"
                    disabled={editing}
                  >
                    {editing ? 'Updating...' : 'Update Reservation'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
    </AdminLayout>
  )
}
