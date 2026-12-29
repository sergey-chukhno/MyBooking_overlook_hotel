"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Pencil, Plus, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { apiClient, roomMerchandisingApi, type PaginatedResponse, type Room, type VirtualSuite } from "@/lib/api"

const CODE_RE = /^[A-Za-z0-9_-]+$/
const CURRENCY_RE = /^[A-Za-z]{3}$/
const MAX_VIRTUAL_SUITE_ROOMS = 10

interface VirtualSuiteFormState {
  propertyPublicId: string
  code: string
  name: string
  description: string
  price: string
  currency: string
  capacity: string
  active: boolean
  componentRoomPublicIds: string[]
}

const EMPTY_FORM: VirtualSuiteFormState = {
  propertyPublicId: "",
  code: "",
  name: "",
  description: "",
  price: "",
  currency: "EUR",
  capacity: "4",
  active: true,
  componentRoomPublicIds: [],
}

function formatMoney(price: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "EUR",
      maximumFractionDigits: 2,
    }).format(price)
  } catch {
    return `${price} ${currency}`
  }
}

function extractError(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const rec = err as {
      detail?: string
      message?: string
      response?: { detail?: string; message?: string; data?: { message?: string } }
    }
    return (
      rec.response?.detail ||
      rec.response?.message ||
      rec.response?.data?.message ||
      rec.detail ||
      rec.message ||
      fallback
    )
  }
  return fallback
}

export function VirtualSuitesPanel({
  rooms,
  propertyPublicId,
  canEdit,
  isGlobalRole,
}: {
  rooms: Room[]
  propertyPublicId: string | null
  canEdit: boolean
  isGlobalRole: boolean
}) {
  const { properties } = useAuth()
  const [suites, setSuites] = useState<VirtualSuite[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<VirtualSuite | null>(null)
  const [form, setForm] = useState<VirtualSuiteFormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<VirtualSuite | null>(null)
  const [fetchedPropRooms, setFetchedPropRooms] = useState<{
    propertyPublicId: string
    rooms: Room[]
  } | null>(null)

  const loadSuites = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await roomMerchandisingApi.listVirtualSuites({
        propertyPublicId: propertyPublicId ?? undefined,
        includeInactive: true,
      })
      setSuites(Array.isArray(list) ? list : [])
    } catch (err) {
      setError(extractError(err, "Unable to load virtual suites."))
    } finally {
      setLoading(false)
    }
  }, [propertyPublicId])

  useEffect(() => {
    let active = true
    roomMerchandisingApi
      .listVirtualSuites({
        propertyPublicId: propertyPublicId ?? undefined,
        includeInactive: true,
      })
      .then((list) => {
        if (!active) return
        setSuites(Array.isArray(list) ? list : [])
        setError(null)
      })
      .catch((err) => {
        if (!active) return
        setError(extractError(err, "Unable to load virtual suites."))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [propertyPublicId])

  const openCreate = () => {
    const defaultProp = propertyPublicId ?? properties[0]?.publicId ?? ""
    const defaultCurrency = properties.find((p) => p.publicId === defaultProp)?.currency ?? "EUR"
    setEditing(null)
    setForm({
      ...EMPTY_FORM,
      propertyPublicId: defaultProp,
      currency: defaultCurrency,
    })
    setModalOpen(true)
  }

  const openEdit = (suite: VirtualSuite) => {
    setEditing(suite)
    setForm({
      propertyPublicId: suite.propertyPublicId ?? "",
      code: suite.code,
      name: suite.name,
      description: suite.description ?? "",
      price: String(suite.price),
      currency: suite.currency || "EUR",
      capacity: String(suite.capacity),
      active: suite.active,
      componentRoomPublicIds: suite.components.map((c) => c.roomPublicId),
    })
    setModalOpen(true)
  }

  const needsPropertyRoomsFetch =
    modalOpen &&
    isGlobalRole &&
    Boolean(form.propertyPublicId) &&
    !rooms.some((r) => r.propertyPublicId === form.propertyPublicId)

  useEffect(() => {
    if (!needsPropertyRoomsFetch || !form.propertyPublicId) return
    const targetPropertyId = form.propertyPublicId
    let active = true
    apiClient
      .get<PaginatedResponse<Room> | Room[]>(
        `/rooms/employee/search?size=200&propertyPublicId=${encodeURIComponent(targetPropertyId)}`,
      )
      .then((response) => {
        if (!active) return
        const list = Array.isArray(response) ? response : response.content ?? []
        setFetchedPropRooms({ propertyPublicId: targetPropertyId, rooms: list })
      })
      .catch(() => {
        if (!active) return
        setFetchedPropRooms({ propertyPublicId: targetPropertyId, rooms: [] })
      })
    return () => {
      active = false
    }
  }, [form.propertyPublicId, needsPropertyRoomsFetch])

  const loadingPropertyRooms =
    needsPropertyRoomsFetch && fetchedPropRooms?.propertyPublicId !== form.propertyPublicId

  const propertyRooms = useMemo(() => {
    if (!form.propertyPublicId) return rooms
    const matchingParent = rooms.filter((r) => r.propertyPublicId === form.propertyPublicId)
    if (matchingParent.length > 0) return matchingParent
    if (fetchedPropRooms?.propertyPublicId === form.propertyPublicId) {
      return fetchedPropRooms.rooms
    }
    return []
  }, [fetchedPropRooms, form.propertyPublicId, rooms])

  const toggleComponentRoom = (roomPublicId: string) => {
    setForm((prev) => {
      const exists = prev.componentRoomPublicIds.includes(roomPublicId)
      if (!exists && prev.componentRoomPublicIds.length >= MAX_VIRTUAL_SUITE_ROOMS) {
        toast.error(`A virtual suite can combine at most ${MAX_VIRTUAL_SUITE_ROOMS} rooms.`)
        return prev
      }
      const next = exists
        ? prev.componentRoomPublicIds.filter((id) => id !== roomPublicId)
        : [...prev.componentRoomPublicIds, roomPublicId]
      return { ...prev, componentRoomPublicIds: next }
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canEdit || saving) return
    const code = form.code.trim().toUpperCase()
    if (!code || !CODE_RE.test(code)) {
      toast.error("Code may only contain letters, digits, underscores, and hyphens (no spaces).")
      return
    }
    const currency = form.currency.trim().toUpperCase()
    if (!CURRENCY_RE.test(currency)) {
      toast.error("Currency must be a 3-letter ISO code (e.g., EUR, USD, CHF).")
      return
    }
    const price = Number.parseFloat(form.price)
    if (!Number.isFinite(price) || price <= 0) {
      toast.error("Price must be greater than 0.")
      return
    }
    const capacityRaw = form.capacity.trim()
    const capacity = Number.parseInt(capacityRaw, 10)
    if (!/^\d+$/.test(capacityRaw) || !Number.isInteger(capacity) || capacity < 1 || capacity > 30) {
      toast.error("Combined capacity must be a whole number between 1 and 30 guests.")
      return
    }
    if (form.componentRoomPublicIds.length < 2 || form.componentRoomPublicIds.length > MAX_VIRTUAL_SUITE_ROOMS) {
      toast.error(`Select between 2 and ${MAX_VIRTUAL_SUITE_ROOMS} connected rooms.`)
      return
    }
    setSaving(true)
    try {
      const payload = {
        propertyPublicId: editing ? undefined : form.propertyPublicId || undefined,
        code,
        name: form.name.trim(),
        description: form.description.trim() || null,
        price,
        currency,
        capacity,
        active: form.active,
        componentRoomPublicIds: form.componentRoomPublicIds,
      }
      if (editing) {
        await roomMerchandisingApi.updateVirtualSuite(editing.publicId, payload)
        toast.success(`Updated ${payload.name}`)
      } else {
        await roomMerchandisingApi.createVirtualSuite(payload)
        toast.success(`Created ${payload.name}`)
      }
      setModalOpen(false)
      await loadSuites()
    } catch (err) {
      toast.error("Could not save virtual suite", {
        description: extractError(
          err,
          "Selected rooms must be in the same hotel and linked by physical connections.",
        ),
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || !canEdit || saving) return
    setSaving(true)
    try {
      await roomMerchandisingApi.deleteVirtualSuite(deleteTarget.publicId)
      toast.success(`Deleted ${deleteTarget.name}`)
      setDeleteTarget(null)
      await loadSuites()
    } catch (err) {
      toast.error("Could not delete virtual suite", {
        description: extractError(err, "Please try again."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Combine connected physical rooms into a single multi-room suite. Availability stays locked to every room inside.
        </p>
        {canEdit && (
          <Button onClick={openCreate} className="ds-3d-copper-btn border-0">
            <Plus className="h-4 w-4 mr-1.5" />
            Add virtual suite
          </Button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-muted/60" />
            ))}
          </div>
        ) : suites.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">No virtual suites configured</p>
            <p className="text-xs text-muted-foreground">
              Link adjacent rooms in the Connections tab first, then combine them here for family or VIP stays.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                <th className="py-3 pl-5 pr-4">Suite</th>
                <th className="py-3 px-4">Rooms</th>
                <th className="py-3 px-4">Capacity</th>
                <th className="py-3 px-4 text-right">Rate</th>
                <th className="py-3 px-4">Status</th>
                {canEdit && <th className="py-3 pl-4 pr-5 text-right w-24">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {suites.map((suite) => (
                <tr key={suite.publicId} className="hover:bg-muted/35 transition-colors">
                  <td className="py-3 pl-5 pr-4">
                    <div className="font-medium text-foreground whitespace-nowrap">{suite.name}</div>
                    <div className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {suite.code}
                      {suite.propertyCode ? ` ${suite.propertyCode}` : ""}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-muted-foreground whitespace-nowrap">
                    {suite.components.map((c) => c.number).join(", ")}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground whitespace-nowrap">
                    {suite.capacity} guests
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    {formatMoney(suite.price, suite.currency)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {suite.active ? (
                      <span className="text-xs text-muted-foreground">Active</span>
                    ) : (
                      <span className="inline-flex rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        Inactive
                      </span>
                    )}
                  </td>
                  {canEdit && (
                    <td className="py-3 pl-4 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          aria-label={`Edit ${suite.name}`}
                          onClick={() => openEdit(suite)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          aria-label={`Delete ${suite.name}`}
                          onClick={() => setDeleteTarget(suite)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? "Edit virtual suite" : "Add virtual suite"}
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-foreground">
                {editing ? "Edit virtual suite" : "Add virtual suite"}
              </h2>
              <Button type="button" variant="ghost" size="icon" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            {!editing && isGlobalRole && properties.length > 1 && (
              <div className="space-y-1.5">
                <Label htmlFor="vs-property">Hotel</Label>
                <Select
                  value={form.propertyPublicId}
                  onValueChange={(v) => {
                    const matched = properties.find((p) => p.publicId === v)
                    setForm((prev) => ({
                      ...prev,
                      propertyPublicId: v,
                      currency: matched?.currency ?? prev.currency,
                      componentRoomPublicIds: [],
                    }))
                  }}
                >
                  <SelectTrigger id="vs-property" className="w-full">
                    <SelectValue placeholder="Select hotel" />
                  </SelectTrigger>
                  <SelectContent>
                    {properties.map((p) => (
                      <SelectItem key={p.publicId} value={p.publicId}>
                        {p.name} ({p.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vs-code">Code</Label>
                <Input
                  id="vs-code"
                  required
                  maxLength={32}
                  placeholder="PRES_FAMILY"
                  value={form.code}
                  onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vs-capacity">Combined capacity</Label>
                <Input
                  id="vs-capacity"
                  type="number"
                  min={1}
                  max={30}
                  required
                  value={form.capacity}
                  onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vs-name">Name</Label>
              <Input
                id="vs-name"
                required
                maxLength={150}
                placeholder="Grand Connecting Family Suite"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-[1fr_84px] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vs-price">Nightly rate</Label>
                <Input
                  id="vs-price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={form.price}
                  onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vs-currency">Currency</Label>
                <Input
                  id="vs-currency"
                  required
                  minLength={3}
                  maxLength={3}
                  value={form.currency}
                  onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value.toUpperCase() }))}
                  className="font-mono uppercase"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vs-description">Description</Label>
              <textarea
                id="vs-description"
                rows={2}
                maxLength={500}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground"
              />
            </div>

            <div className="space-y-2">
              <Label>Connected rooms (select 2–{MAX_VIRTUAL_SUITE_ROOMS})</Label>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                {loadingPropertyRooms ? (
                  <p className="p-3 text-xs text-muted-foreground">Loading rooms for this hotel...</p>
                ) : propertyRooms.length === 0 ? (
                  <p className="p-3 text-xs text-muted-foreground">No rooms available for this hotel.</p>
                ) : (
                  propertyRooms.map((r) => {
                    const checked = form.componentRoomPublicIds.includes(r.publicId)
                    const atLimit = !checked && form.componentRoomPublicIds.length >= MAX_VIRTUAL_SUITE_ROOMS
                    return (
                      <label
                        key={r.publicId}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-muted/40 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={atLimit}
                            onChange={() => toggleComponentRoom(r.publicId)}
                            className="h-4 w-4 rounded border-input disabled:opacity-50"
                          />
                          <span className="font-mono text-xs font-medium">{r.number}</span>
                          <span className="text-muted-foreground">{r.roomType.toLowerCase()}</span>
                        </span>
                        <span className="text-xs text-muted-foreground">{r.capacity} guests</span>
                      </label>
                    )
                  })
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked }))}
                className="h-4 w-4 rounded border-input"
              />
              Active (visible to guests)
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving || form.componentRoomPublicIds.length < 2}
                className="ds-3d-copper-btn border-0"
              >
                {saving ? "Saving..." : editing ? "Save virtual suite" : "Create virtual suite"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Delete virtual suite"
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 space-y-4 shadow-lg">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Delete {deleteTarget.name}?
            </h2>
            <p className="text-sm text-muted-foreground">
              Individual rooms remain intact and can still be sold separately.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={saving} onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button variant="destructive" disabled={saving} onClick={() => void handleDelete()}>
                {saving ? "Deleting..." : "Delete virtual suite"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
