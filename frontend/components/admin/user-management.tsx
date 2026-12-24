"use client"

import { useState, useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AdminLayout } from '@/components/admin/admin-layout'
import { useAuth } from '@/components/auth-provider'
import { BentoKpiCard, DS_CHART_PALETTE, DsChartTooltip } from '@/components/ds'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { 
  Users, 
  Download,
  Search, 
  Filter, 
  Plus,
  Edit,
  Trash2,
  User,
  UserCheck,
  Shield
} from 'lucide-react'
import { COMPONENT_TEMPLATES } from '@/lib/style-constants'
import { apiClient, API_ENDPOINTS, User as UserType, authApi } from '@/lib/api'
import { downloadCsvFile } from '@/lib/csv-export'
import {
  CANONICAL_ASSIGNABLE_ROLES,
  canManageUsers,
  getRoleBadgeClass,
  getRoleLabel,
  normalizeRoleForDisplay,
  type CanonicalRole,
} from '@/lib/rbac'

export function UserManagement() {
  const { user: currentUser } = useAuth()
  const canWriteUsers = canManageUsers(currentUser?.role)
  const [users, setUsers] = useState<UserType[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedRole, setSelectedRole] = useState<string>('all')
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [showEditForm, setShowEditForm] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [selectedUser, setSelectedUser] = useState<UserType | null>(null)
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    birthDate: '',
    role: 'CLIENT' as CanonicalRole,
    password: ''
  })
  const [editFormData, setEditFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    birthDate: '',
    role: 'CLIENT' as CanonicalRole
  })

  useEffect(() => {
    fetchUsers()
  }, [])

  const fetchUsers = async () => {
    try {
      setLoading(true)
      // Use auth API to get all users data
      const allUsers = await authApi.getAllUsers()
      
      // Transform users to the expected format
      const transformedUsers: UserType[] = allUsers.map((user: any) => ({
        publicId: user.publicId,
        id: user.publicId,
        firstName: user.firstName || 'Unknown',
        lastName: user.lastName || 'User',
        email: user.email,
        phone: user.phone || '+1 (555) 000-0000',
        address: user.address || '123 User Street, User City, UC 12345',
        birthDate: user.birthDate || '1990-01-01',
        role: normalizeRoleForDisplay(user.role),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      }))
      
      setUsers(transformedUsers)
    } catch (error) {
      console.error('Failed to fetch users:', error)
      setUsers([])
    } finally {
      setLoading(false)
    }
  }

  const filteredUsers = users.filter(user => {
    const matchesSearch = user.firstName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         user.lastName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         user.email.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesRole =
      selectedRole === 'all' ||
      user.role === selectedRole ||
      normalizeRoleForDisplay(user.role) === selectedRole
    return matchesSearch && matchesRole
  })

  const getRoleIcon = (role: string) => {
    const canonical = normalizeRoleForDisplay(role)
    if (canonical === 'SUPER_ADMIN' || canonical === 'PROPERTY_MANAGER' || canonical === 'AUDITOR') {
      return <Shield className="h-4 w-4" />
    }
    if (canonical !== 'CLIENT' && canonical !== 'GUEST') {
      return <UserCheck className="h-4 w-4" />
    }
    return <User className="h-4 w-4" />
  }

  const getRoleBadgeVariant = (role: string) => {
    switch (role) {
      case 'ADMIN':
        return 'destructive'
      case 'EMPLOYEE':
        return 'default'
      case 'CLIENT':
        return 'secondary'
      default:
        return 'outline'
    }
  }

  const handleEditUser = (userPublicId: string) => {
    const user = users.find(u => u.publicId === userPublicId)
    if (user) {
      setEditFormData({
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone || '',
        address: user.address || '',
        birthDate: user.birthDate || '',
        role: normalizeRoleForDisplay(user.role)
      })
      setSelectedUser(user)
      setShowEditForm(true)
    }
  }

  const handleDeleteUser = async (userPublicId: string) => {
    const user = users.find(u => u.publicId === userPublicId)
    if (!user) return

    const confirmMessage = `Are you sure you want to delete ${user.firstName} ${user.lastName}?\n\nThis action cannot be undone and will permanently remove the user from the system.`
    
    if (!confirm(confirmMessage)) {
      return
    }

    try {
      await apiClient.delete(API_ENDPOINTS.ADMIN_USERS.DELETE(userPublicId))
      alert(`User ${user.firstName} ${user.lastName} has been deleted successfully!`)
      fetchUsers()
    } catch (error: any) {
      console.error('Failed to delete user:', error)
      const errorMessage = error?.message || 'Network error occurred'
      alert(`Failed to delete user: ${errorMessage}`)
    }
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (creating) return

    try {
      setCreating(true)
      
      // Create the user
      await apiClient.post(API_ENDPOINTS.ADMIN_USERS.CREATE, formData)
      
      // Reset form and close modal
      setFormData({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        address: '',
        birthDate: '',
        role: 'CLIENT',
        password: ''
      })
      setShowCreateForm(false)

      // Refresh user list
      fetchUsers()

      alert('User created successfully!')
    } catch (error: any) {
      console.error('Failed to create user:', error)
      const errorMessage = error?.response?.data?.message || error?.message || 'Unknown error'
      alert(`Failed to create user: ${errorMessage}`)
    } finally {
      setCreating(false)
    }
  }

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (editing || !selectedUser) return

    try {
      setEditing(true)

      const userUpdateData = {
        firstName: editFormData.firstName,
        lastName: editFormData.lastName,
        email: editFormData.email,
        phone: editFormData.phone,
        address: editFormData.address,
        birthDate: editFormData.birthDate,
        role: editFormData.role,
      }

      // Update the user
      await apiClient.put(API_ENDPOINTS.ADMIN_USERS.UPDATE(selectedUser.publicId), userUpdateData)

      // Reset form and close modal
      setEditFormData({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        address: '',
        birthDate: '',
        role: 'CLIENT'
      })
      setShowEditForm(false)
      setSelectedUser(null)

      // Refresh user list
      fetchUsers()

      alert('User updated successfully!')
    } catch (error: any) {
      console.error('Failed to update user:', error)
      const errorMessage = error?.response?.data?.message || error?.message || 'Unknown error'
      alert(`Failed to update user: ${errorMessage}`)
    } finally {
      setEditing(false)
    }
  }

  const handleFormChange = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleEditFormChange = (field: string, value: string) => {
    setEditFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const roleChartData = useMemo(() => {
    const counts = new Map<string, number>()
    for (const u of users) {
      const label = getRoleLabel(u.role)
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count)
  }, [users])

  const privilegedCount = useMemo(
    () =>
      users.filter((u) => {
        const r = normalizeRoleForDisplay(u.role)
        return r === 'SUPER_ADMIN' || r === 'PROPERTY_MANAGER' || r === 'AUDITOR'
      }).length,
    [users],
  )
  const clientCount = useMemo(
    () => users.filter((u) => normalizeRoleForDisplay(u.role) === 'CLIENT').length,
    [users],
  )
  const staffCount = users.length - privilegedCount - clientCount

  const handleExportUsersCsv = () => {
    if (filteredUsers.length === 0) {
      toast.info('No users available to export')
      return
    }
    const headers = ['Reference', 'First Name', 'Last Name', 'Email', 'Role', 'Phone', 'Member Since']
    const rows = filteredUsers.map((u) => [
      String(u.publicId ?? u.id ?? '').replace(/-/g, '').slice(0, 8).toUpperCase(),
      u.firstName,
      u.lastName,
      u.email,
      getRoleLabel(u.role),
      u.phone ?? '',
      u.createdAt ? u.createdAt.slice(0, 10) : '',
    ])
    downloadCsvFile('mybooking-access-roles.csv', headers, rows)
    toast.success(`Exported ${filteredUsers.length} users to CSV`)
  }

  const headerActions = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleExportUsersCsv}
        className="ds-3d-copper-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Export CSV</span>
      </button>
      {canWriteUsers && (
        <button
          type="button"
          onClick={() => setShowCreateForm(true)}
          className="ds-3d-card inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-foreground"
        >
          <Plus className="h-3.5 w-3.5 text-[#E08E45]" />
          <span className="hidden sm:inline">Add User</span>
        </button>
      )}
    </div>
  )

  const layoutSubtitle = canWriteUsers
    ? 'Manage canonical RBAC identities, role distribution, and permissions'
    : 'Read-only inspection of canonical RBAC identities and role distribution'

  if (loading) {
    return (
      <AdminLayout title="User Management" subtitle={layoutSubtitle} headerActions={headerActions}>
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <Card key={i} className="animate-pulse">
                <CardHeader>
                  <div className="h-4 bg-muted rounded w-3/4"></div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <div className="h-3 bg-muted rounded w-full"></div>
                    <div className="h-3 bg-muted rounded w-2/3"></div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </AdminLayout>
    )
  }

  return (
    <AdminLayout title="User Management" subtitle={layoutSubtitle} headerActions={headerActions}>
    <div className="space-y-6">

      {/* Live Identity KPIs & Role Distribution Chart */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BentoKpiCard label="TOTAL IDENTITIES" value={users.length} accent="default" icon={<Users className="h-4 w-4" />} />
        <BentoKpiCard label="PRIVILEGED ROLES" value={privilegedCount} accent="copper" icon={<Shield className="h-4 w-4" />} />
        <BentoKpiCard label="OPERATIONAL STAFF" value={staffCount} accent="emerald" icon={<UserCheck className="h-4 w-4" />} />
        <BentoKpiCard label="GUEST CLIENTS" value={clientCount} accent="default" icon={<User className="h-4 w-4" />} />
      </div>

      {roleChartData.length > 0 && (
        <div className="ds-3d-card rounded-[20px] p-5">
          <h2 className="mb-3 font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
            CANONICAL RBAC ROLE DISTRIBUTION
          </h2>
          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roleChartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/70" />
                <XAxis dataKey="role" tickLine={false} axisLine={false} tick={{ fill: 'currentColor', fontSize: 11, fontFamily: 'var(--font-mono)' }} className="text-muted-foreground" />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'currentColor', fontSize: 11, fontFamily: 'var(--font-mono)' }} className="text-muted-foreground" />
                <Tooltip
                  cursor={false}
                  content={<DsChartTooltip valueFormatter={(v) => `${v} ${v === 1 ? 'user' : 'users'}`} hideZero />}
                />
                <Bar
                  dataKey="count"
                  maxBarSize={38}
                  radius={[8, 8, 0, 0]}
                  activeBar={{ fillOpacity: 1, stroke: '#FFF7ED', strokeWidth: 1 }}
                >
                  {roleChartData.map((entry, idx) => (
                    <Cell key={entry.role} fill={DS_CHART_PALETTE[idx % DS_CHART_PALETTE.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                <Input
                  placeholder="Search users..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="px-3 py-2 border border-border rounded-md bg-background text-foreground"
              >
                <option value="all">All Roles</option>
                {CANONICAL_ASSIGNABLE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {getRoleLabel(role)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Users Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredUsers.map((user) => (
          <Card key={user.publicId ?? user.id} className={COMPONENT_TEMPLATES.cardHover}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    {getRoleIcon(user.role)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <CardTitle className="truncate text-base">
                      {user.firstName} {user.lastName}
                    </CardTitle>
                    <p className="truncate text-xs text-muted-foreground" title={user.email}>
                      {user.email}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] ${getRoleBadgeClass(
                    user.role,
                  )}`}
                >
                  {getRoleLabel(user.role)}
                </span>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Phone:</span>
                  <span className="text-sm">{user.phone}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Address:</span>
                  <span className="text-sm truncate">{user.address}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-sm text-muted-foreground">Member since:</span>
                  <span className="text-sm">
                    {new Date(user.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
              {canWriteUsers && (
                <div className="flex gap-2 mt-4">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="flex-1"
                    onClick={() => handleEditUser(user.publicId)}
                  >
                    <Edit className="h-4 w-4 mr-2" />
                    Edit
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="flex-1"
                    onClick={() => handleDeleteUser(user.publicId)}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Empty State */}
      {filteredUsers.length === 0 && (
        <Card>
          <CardContent className="text-center py-8">
            <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">No users found</h3>
            <p className="text-muted-foreground">
              {searchTerm || selectedRole !== 'all' 
                ? 'Try adjusting your search or filter criteria'
                : 'No users have been created yet'
              }
            </p>
          </CardContent>
        </Card>
      )}

      {/* Create User Form Modal */}
      {canWriteUsers && showCreateForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md mx-4">
            <CardHeader>
              <CardTitle>Create New User</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateUser} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium">First Name</label>
                    <Input
                      value={formData.firstName}
                      onChange={(e) => handleFormChange('firstName', e.target.value)}
                      placeholder="John"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Last Name</label>
                    <Input
                      value={formData.lastName}
                      onChange={(e) => handleFormChange('lastName', e.target.value)}
                      placeholder="Doe"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-sm font-medium">Email</label>
                  <Input
                    type="email"
                    value={formData.email}
                    onChange={(e) => handleFormChange('email', e.target.value)}
                    placeholder="john@example.com"
                    required
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Password</label>
                  <Input
                    type="password"
                    value={formData.password}
                    onChange={(e) => handleFormChange('password', e.target.value)}
                    placeholder="Enter password"
                    required
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Phone</label>
                  <Input
                    value={formData.phone}
                    onChange={(e) => handleFormChange('phone', e.target.value)}
                    placeholder="+1 (555) 123-4567"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Address</label>
                  <Input
                    value={formData.address}
                    onChange={(e) => handleFormChange('address', e.target.value)}
                    placeholder="123 Main St, City, State 12345"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Birth Date</label>
                  <Input
                    type="date"
                    value={formData.birthDate}
                    onChange={(e) => handleFormChange('birthDate', e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Role</label>
                  <select
                    value={formData.role}
                    onChange={(e) => handleFormChange('role', e.target.value)}
                    className="w-full p-2 border rounded-md"
                    required
                  >
                    {CANONICAL_ASSIGNABLE_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {getRoleLabel(role)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowCreateForm(false)}
                    className="flex-1"
                    disabled={creating}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="flex-1"
                    disabled={creating}
                  >
                    {creating ? 'Creating...' : 'Create User'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Edit User Form Modal */}
      {canWriteUsers && showEditForm && selectedUser && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md mx-4">
            <CardHeader>
              <CardTitle>Edit User {selectedUser.firstName} {selectedUser.lastName}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUpdateUser} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium">First Name</label>
                    <Input
                      value={editFormData.firstName}
                      onChange={(e) => handleEditFormChange('firstName', e.target.value)}
                      placeholder="John"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Last Name</label>
                    <Input
                      value={editFormData.lastName}
                      onChange={(e) => handleEditFormChange('lastName', e.target.value)}
                      placeholder="Doe"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-sm font-medium">Email</label>
                  <Input
                    type="email"
                    value={editFormData.email}
                    onChange={(e) => handleEditFormChange('email', e.target.value)}
                    placeholder="john@example.com"
                    required
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Phone</label>
                  <Input
                    value={editFormData.phone}
                    onChange={(e) => handleEditFormChange('phone', e.target.value)}
                    placeholder="+1 (555) 123-4567"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Address</label>
                  <Input
                    value={editFormData.address}
                    onChange={(e) => handleEditFormChange('address', e.target.value)}
                    placeholder="123 Main St, City, State 12345"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Birth Date</label>
                  <Input
                    type="date"
                    value={editFormData.birthDate}
                    onChange={(e) => handleEditFormChange('birthDate', e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">Role</label>
                  <select
                    value={editFormData.role}
                    onChange={(e) => handleEditFormChange('role', e.target.value)}
                    className="w-full p-2 border rounded-md"
                    required
                  >
                    {CANONICAL_ASSIGNABLE_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {getRoleLabel(role)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowEditForm(false)
                      setSelectedUser(null)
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
                    {editing ? 'Updating...' : 'Update User'}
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