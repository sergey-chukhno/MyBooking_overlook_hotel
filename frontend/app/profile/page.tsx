"use client"

import { useEffect, useState } from "react"
import {
  Bell,
  Check,
  KeyRound,
  Save,
  ShieldCheck,
  Smartphone,
  User,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { GuestPortalShell } from "@/components/ds"
import { ProtectedRoute } from "@/components/protected-route"
import { useAuth } from "@/components/auth-provider"
import { authApi } from "@/lib/api"
import { getRoleBadgeClass, getRoleLabel } from "@/lib/rbac"

const NOTIFICATION_CATEGORIES = [
  {
    type: "BOOKING_REMINDERS",
    label: "Booking Reminders",
    desc: "Reservation confirmations, check-in alerts, and stay updates",
    defaults: { emailEnabled: true, smsEnabled: false, pushEnabled: true },
  },
  {
    type: "LOYALTY_UPDATES",
    label: "Loyalty Updates",
    desc: "Points earned, redeemed, and cancellation clawback notices",
    defaults: { emailEnabled: true, smsEnabled: false, pushEnabled: true },
  },
  {
    type: "MARKETING_OFFERS",
    label: "Offers & Journal",
    desc: "Seasonal packages, experiences, and Overlook newsletters",
    defaults: { emailEnabled: false, smsEnabled: false, pushEnabled: false },
  },
] as const

type CategoryPrefState = Record<
  string,
  { emailEnabled: boolean; smsEnabled: boolean; pushEnabled: boolean }
>

function buildDefaultPrefs(): CategoryPrefState {
  const initial: CategoryPrefState = {}
  for (const cat of NOTIFICATION_CATEGORIES) {
    initial[cat.type] = { ...cat.defaults }
  }
  return initial
}

export default function ProfilePage() {
  const { user, refreshAuth } = useAuth()
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPrefs, setSavingPrefs] = useState(false)

  // Strictly matches backend ClientProfileUpdateDto (no unsaved city/country/postalCode)
  const [profile, setProfile] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    address: "",
    birthDate: "",
  })

  const [preferences, setPreferences] = useState<CategoryPrefState>(buildDefaultPrefs)

  useEffect(() => {
    if (!user) return
    setProfile({
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      phone: user.phone || "",
      address: user.address || "",
      birthDate: user.birthDate || user.dateOfBirth || "",
    })
  }, [user])

  useEffect(() => {
    let active = true
    if (!user) return
    authApi
      .getNotificationPreferences()
      .then((rows) => {
        if (!active || !Array.isArray(rows) || rows.length === 0) return
        setPreferences((prev) => {
          const next = { ...prev }
          for (const row of rows) {
            if (row.notificationType in next) {
              next[row.notificationType] = {
                emailEnabled: Boolean(row.emailEnabled),
                smsEnabled: Boolean(row.smsEnabled),
                pushEnabled: Boolean(row.pushEnabled),
              }
            }
          }
          return next
        })
      })
      .catch(() => {
        // Non-fatal: defaults remain editable
      })
    return () => {
      active = false
    }
  }, [user])

  const handleProfileUpdate = async () => {
    if (!profile.firstName.trim() || !profile.lastName.trim() || !profile.phone.trim() || !profile.address.trim() || !profile.birthDate) {
      toast.error("Please fill in first name, last name, phone, address, and birth date.")
      return
    }
    setSavingProfile(true)
    try {
      await authApi.updateProfile({
        firstName: profile.firstName.trim(),
        lastName: profile.lastName.trim(),
        phone: profile.phone.trim(),
        address: profile.address.trim(),
        birthDate: profile.birthDate,
      })
      await refreshAuth()
      toast.success("Profile updated successfully!")
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update profile. Please try again."
      toast.error(message)
    } finally {
      setSavingProfile(false)
    }
  }

  const handlePreferencesUpdate = async () => {
    setSavingPrefs(true)
    try {
      await Promise.all(
        NOTIFICATION_CATEGORIES.map((cat) =>
          authApi.updateNotificationPreferences({
            notificationType: cat.type,
            ...preferences[cat.type],
          }),
        ),
      )
      toast.success("Notification preferences saved!")
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update preferences. Please try again."
      toast.error(message)
    } finally {
      setSavingPrefs(false)
    }
  }

  const updatePrefChannel = (
    type: string,
    channel: "emailEnabled" | "smsEnabled" | "pushEnabled",
    checked: boolean,
  ) => {
    setPreferences((prev) => ({
      ...prev,
      [type]: {
        ...prev[type],
        [channel]: checked,
      },
    }))
  }

  return (
    <ProtectedRoute>
      <GuestPortalShell>
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-copper)]">
                Guest Account
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
                Profile &amp; Preferences
              </h1>
              <p className="text-sm text-muted-foreground">
                Manage your personal details, identity security, and communication settings
              </p>
            </div>
            {user?.role && (
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide ${getRoleBadgeClass(user.role)}`}
              >
                {getRoleLabel(user.role)}
              </span>
            )}
          </div>

          <Tabs defaultValue="profile" className="space-y-5">
            <TabsList className="grid w-full grid-cols-3 rounded-2xl bg-muted/60 p-1">
              <TabsTrigger value="profile" className="rounded-xl text-xs sm:text-sm">
                Personal Info
              </TabsTrigger>
              <TabsTrigger value="security" className="rounded-xl text-xs sm:text-sm">
                Identity &amp; Security
              </TabsTrigger>
              <TabsTrigger value="preferences" className="rounded-xl text-xs sm:text-sm">
                Notifications
              </TabsTrigger>
            </TabsList>

            <TabsContent value="profile">
              <div className="ds-3d-card rounded-[24px] p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <User className="h-5 w-5 text-[var(--accent-copper)]" />
                  <h2 className="font-display text-xl font-bold text-foreground">Personal Information</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="firstName">First Name</Label>
                    <Input
                      id="firstName"
                      required
                      maxLength={50}
                      className="rounded-xl"
                      value={profile.firstName}
                      onChange={(e) => setProfile((p) => ({ ...p, firstName: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="lastName">Last Name</Label>
                    <Input
                      id="lastName"
                      required
                      maxLength={50}
                      className="rounded-xl"
                      value={profile.lastName}
                      onChange={(e) => setProfile((p) => ({ ...p, lastName: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email Address</Label>
                    <Input
                      id="email"
                      type="email"
                      disabled
                      className="rounded-xl bg-muted/60 text-muted-foreground"
                      value={user?.email || ""}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Managed by Keycloak Identity
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="phone">Phone Number</Label>
                    <Input
                      id="phone"
                      type="tel"
                      required
                      maxLength={32}
                      className="rounded-xl"
                      value={profile.phone}
                      onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="space-y-1.5 max-w-xs">
                  <Label htmlFor="birthDate">Date of Birth</Label>
                  <Input
                    id="birthDate"
                    type="date"
                    required
                    max={new Date().toISOString().split("T")[0]}
                    className="rounded-xl font-mono text-xs"
                    value={profile.birthDate}
                    onChange={(e) => setProfile((p) => ({ ...p, birthDate: e.target.value }))}
                  />
                </div>

                <Separator />

                <div className="space-y-1.5">
                  <Label htmlFor="address">Mailing Address</Label>
                  <Textarea
                    id="address"
                    required
                    maxLength={255}
                    rows={2}
                    className="rounded-xl"
                    value={profile.address}
                    onChange={(e) => setProfile((p) => ({ ...p, address: e.target.value }))}
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    onClick={() => void handleProfileUpdate()}
                    disabled={savingProfile}
                    className="rounded-xl ds-3d-copper-btn border-0 font-semibold px-6"
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {savingProfile ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="security">
              <div className="ds-3d-card rounded-[24px] p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[var(--accent-copper)]" />
                  <h2 className="font-display text-xl font-bold text-foreground">
                    Keycloak Identity, MFA &amp; Passkeys
                  </h2>
                </div>

                <p className="text-sm text-muted-foreground leading-relaxed">
                  Passwords, multi-factor authentication (TOTP), and WebAuthn passkeys are managed exclusively by the MyBooking Keycloak Identity Provider. Your browser never stores raw access or refresh tokens.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <p className="text-sm font-semibold text-foreground">Confidential BFF Session</p>
                    <p className="text-xs text-muted-foreground">
                      HttpOnly session cookie backed by encrypted Redis storage and CSRF protection.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-1.5">
                    <KeyRound className="h-4 w-4 text-[var(--accent-copper)]" />
                    <p className="text-sm font-semibold text-foreground">TOTP &amp; Passkeys</p>
                    <p className="text-xs text-muted-foreground">
                      Configure authenticator apps or hardware passkeys through your Keycloak Account console.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-1.5">
                    <Smartphone className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <p className="text-sm font-semibold text-foreground">Zero Offline PII</p>
                    <p className="text-xs text-muted-foreground">
                      Overlook&rsquo;s Service Worker caches only public static assets — never your stays or profile.
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">Authenticated Identity</span>
                  <span className="font-mono font-semibold text-foreground">{user?.email}</span>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="preferences">
              <div className="ds-3d-card rounded-[24px] p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <Bell className="h-5 w-5 text-[var(--accent-copper)]" />
                  <h2 className="font-display text-xl font-bold text-foreground">Notification Preferences</h2>
                </div>

                <div className="divide-y divide-border/70">
                  {NOTIFICATION_CATEGORIES.map((cat) => {
                    const row = preferences[cat.type]
                    return (
                      <div key={cat.type} className="py-4 space-y-3">
                        <div>
                          <p className="text-sm font-semibold text-foreground">{cat.label}</p>
                          <p className="text-xs text-muted-foreground">{cat.desc}</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {(
                            [
                              { key: "emailEnabled", label: "Email" },
                              { key: "smsEnabled", label: "SMS" },
                              { key: "pushEnabled", label: "Push" },
                            ] as const
                          ).map((channel) => (
                            <div
                              key={channel.key}
                              className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-3.5 py-2.5"
                            >
                              <Label
                                htmlFor={`${cat.type}-${channel.key}`}
                                className="text-xs font-medium text-foreground"
                              >
                                {channel.label}
                              </Label>
                              <Switch
                                id={`${cat.type}-${channel.key}`}
                                checked={row[channel.key]}
                                onCheckedChange={(checked) =>
                                  updatePrefChannel(cat.type, channel.key, checked)
                                }
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    onClick={() => void handlePreferencesUpdate()}
                    disabled={savingPrefs}
                    className="rounded-xl ds-3d-copper-btn border-0 font-semibold px-6"
                  >
                    <Check className="h-4 w-4 mr-2" />
                    {savingPrefs ? "Saving..." : "Save Preferences"}
                  </Button>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </GuestPortalShell>
    </ProtectedRoute>
  )
}
