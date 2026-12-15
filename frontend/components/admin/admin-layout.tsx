"use client"

import { useState } from 'react'
import { useAuth } from '@/components/auth-provider'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { PropertySwitcher } from '@/components/property-switcher'
import {
  canManageSettings,
  canViewAnalytics,
  canViewEmployees,
  canViewEvents,
  canViewFeedback,
  canViewLoyalty,
  canViewReservations,
  canViewRooms,
  canViewUsers,
  getRoleLabel,
  isReadOnlyAuditor,
} from '@/lib/rbac'
import { 
  LayoutDashboard, 
  Users, 
  Building2, 
  Calendar, 
  UserCheck, 
  MessageSquare, 
  Gift,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Bell,
  User,
  Eye
} from 'lucide-react'

interface AdminLayoutProps {
  children: React.ReactNode
}

export function AdminLayout({ children }: AdminLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { user, logout } = useAuth()

  const role = user?.role
  const auditorMode = isReadOnlyAuditor(role)
  const roleLabel = getRoleLabel(role)

  const allNavigationItems = [
    { name: 'Dashboard', href: '/admin', icon: LayoutDashboard, visible: true },
    { name: 'Users', href: '/admin/users', icon: Users, visible: canViewUsers(role) },
    { name: 'Rooms', href: '/admin/rooms', icon: Building2, visible: canViewRooms(role) },
    { name: 'Reservations', href: '/admin/reservations', icon: Calendar, visible: canViewReservations(role) },
    { name: 'Events', href: '/admin/events', icon: Calendar, visible: canViewEvents(role) },
    { name: 'Employees', href: '/admin/employees', icon: UserCheck, visible: canViewEmployees(role) },
    { name: 'Feedback', href: '/admin/feedback', icon: MessageSquare, visible: canViewFeedback(role) },
    { name: 'Loyalty', href: '/admin/loyalty', icon: Gift, visible: canViewLoyalty(role) },
    { name: 'Analytics', href: '/admin/analytics', icon: BarChart3, visible: canViewAnalytics(role) },
    { name: 'Settings', href: '/admin/settings', icon: Settings, visible: canManageSettings(role) },
  ]
  const navigationItems = allNavigationItems.filter((item) => item.visible)

  const handleLogout = () => {
    void logout()
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Sidebar */}
      <div className={`fixed inset-y-0 left-0 z-50 w-64 bg-card border-r border-border transform transition-transform duration-300 ease-in-out ${
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      } lg:translate-x-0`}>
        <div className="flex items-center justify-between h-16 px-6 border-b border-border">
          <div className="flex items-center space-x-2">
            <Building2 className="h-8 w-8 text-primary" />
            <span className="text-xl font-bold text-foreground">MyBooking</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <nav className="mt-6 px-3">
          <div className="space-y-1">
            {navigationItems.map((item) => {
              const Icon = item.icon
              return (
                <a
                  key={item.name}
                  href={item.href}
                  className="flex items-center px-3 py-2 text-sm font-medium rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  <Icon className="mr-3 h-4 w-4" />
                  {item.name}
                </a>
              )
            })}
          </div>
        </nav>

        {/* User info at bottom */}
        <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-border">
          <div className="flex items-center space-x-3">
            <div className="flex-shrink-0">
              <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center">
                <User className="h-4 w-4 text-primary-foreground" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {user?.email}
              </p>
              {user && (
                <Badge variant="secondary" className="mt-1 text-[10px] font-medium">
                  {roleLabel}
                </Badge>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="lg:pl-64">
        {/* Top header */}
        <header className="bg-card border-b border-border sticky top-0 z-40">
          <div className="flex items-center justify-between h-16 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </Button>
              <h1 className="ml-2 text-lg font-semibold text-foreground">
                Admin Dashboard
              </h1>
            </div>

            <div className="flex items-center space-x-3">
              <PropertySwitcher />
              <Button variant="ghost" size="sm" aria-label="Notifications">
                <Bell className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Log out">
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </header>

        {/* Read-Only Auditor Banner */}
        {auditorMode && (
          <div
            role="status"
            data-testid="auditor-readonly-banner"
            className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 sm:px-6 lg:px-8 text-amber-900 flex items-center gap-2 text-sm"
          >
            <Eye className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              <strong>Read-Only Auditor Mode:</strong> You have cross-property inspection access. All create, update, and delete actions are disabled by backend security policy.
            </span>
          </div>
        )}

        {/* Page content */}
        <main className="p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black bg-opacity-50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  )
}
