"use client"

import { useCallback, useEffect, useState } from "react"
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
import {
  roomMerchandisingApi,
  type RoomAttribute,
  type RoomAttributeCategory,
} from "@/lib/api"
import {
  ATTRIBUTE_CATEGORY_LABELS,
  ATTRIBUTE_ICON_OPTIONS,
  RoomAttributeIcon,
} from "@/lib/room-attribute-icons"
import { normalizeRoleForDisplay } from "@/lib/rbac"

const CATEGORIES = Object.keys(ATTRIBUTE_CATEGORY_LABELS) as RoomAttributeCategory[]
const CODE_RE = /^[A-Za-z0-9_-]+$/
const CURRENCY_RE = /^[A-Za-z]{3}$/

interface AttributeFormState {
  code: string
  name: string
  category: RoomAttributeCategory
  supplementPrice: string
  currency: string
  iconKey: string
  active: boolean
}

const EMPTY_FORM: AttributeFormState = {
  code: "",
  name: "",
  category: "VIEW",
  supplementPrice: "0",
  currency: "EUR",
  iconKey: "mountain",
  active: true,
}

function formatMoney(amount: number, currency: string): string {
  if (!amount) return "Included"
  try {
    return `+${new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "EUR",
      maximumFractionDigits: 2,
    }).format(amount)}`
  } catch {
    return `+${amount} ${currency}`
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

export function RoomAttributesPanel() {
  const { user } = useAuth()
  const isSuperAdmin = normalizeRoleForDisplay(user?.role) === "SUPER_ADMIN"

  const [attributes, setAttributes] = useState<RoomAttribute[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<RoomAttribute | null>(null)
  const [form, setForm] = useState<AttributeFormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<RoomAttribute | null>(null)

  const loadAttributes = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await roomMerchandisingApi.listAttributes(true)
      setAttributes(Array.isArray(list) ? list : [])
    } catch (err) {
      setError(extractError(err, "Unable to load room attributes."))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    roomMerchandisingApi
      .listAttributes(true)
      .then((list) => {
        if (!active) return
        setAttributes(Array.isArray(list) ? list : [])
        setError(null)
      })
      .catch((err) => {
        if (!active) return
        setError(extractError(err, "Unable to load room attributes."))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setModalOpen(true)
  }

  const openEdit = (attr: RoomAttribute) => {
    setEditing(attr)
    setForm({
      code: attr.code,
      name: attr.name,
      category: attr.category,
      supplementPrice: String(attr.supplementPrice ?? 0),
      currency: attr.currency || "EUR",
      iconKey: attr.iconKey || "mountain",
      active: attr.active,
    })
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving || !isSuperAdmin) return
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
    const price = Number.parseFloat(form.supplementPrice)
    if (!Number.isFinite(price) || price < 0) {
      toast.error("Supplement price must be 0 or greater.")
      return
    }
    setSaving(true)
    try {
      const payload = {
        code,
        name: form.name.trim(),
        category: form.category,
        supplementPrice: price,
        currency,
        iconKey: form.iconKey || null,
        active: form.active,
      }
      if (editing) {
        await roomMerchandisingApi.updateAttribute(editing.publicId, payload)
        toast.success(`Updated attribute ${payload.name}`)
      } else {
        await roomMerchandisingApi.createAttribute(payload)
        toast.success(`Created attribute ${payload.name}`)
      }
      setModalOpen(false)
      await loadAttributes()
    } catch (err) {
      toast.error("Could not save attribute", {
        description: extractError(err, "Check that the code is unique and valid."),
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || saving || !isSuperAdmin) return
    setSaving(true)
    try {
      await roomMerchandisingApi.deleteAttribute(deleteTarget.publicId)
      toast.success(`Deleted attribute ${deleteTarget.name}`)
      setDeleteTarget(null)
      await loadAttributes()
    } catch (err) {
      toast.error("Could not delete attribute", {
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
          {isSuperAdmin
            ? "Chain-wide suite features guests can filter by on the booking portal."
            : "Chain-wide suite features. Only Super Admins can edit this catalog."}
        </p>
        {isSuperAdmin && (
          <Button onClick={openCreate} className="ds-3d-copper-btn rounded-lg border-0">
            <Plus className="h-4 w-4 mr-1.5" />
            Add attribute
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
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-md bg-muted/60" />
            ))}
          </div>
        ) : attributes.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">No room attributes configured</p>
            <p className="text-xs text-muted-foreground">
              Add features like Alpine View or Balcony so guests can filter suites by preference.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                <th className="py-3 pl-5 pr-4">Feature</th>
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Supplement</th>
                <th className="py-3 px-4">Status</th>
                {isSuperAdmin && <th className="py-3 pl-4 pr-5 text-right w-24">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {attributes.map((attr) => (
                <tr key={attr.publicId} className="hover:bg-muted/35 transition-colors">
                  <td className="py-3 pl-5 pr-4 font-medium text-foreground whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <RoomAttributeIcon iconKey={attr.iconKey} className="h-4 w-4 text-muted-foreground" />
                      {attr.name}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-muted-foreground whitespace-nowrap">
                    {attr.code}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground whitespace-nowrap">
                    {ATTRIBUTE_CATEGORY_LABELS[attr.category] ?? attr.category}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    {formatMoney(attr.supplementPrice, attr.currency)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {attr.active ? (
                      <span className="text-xs text-muted-foreground">Active</span>
                    ) : (
                      <span className="inline-flex rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        Inactive
                      </span>
                    )}
                  </td>
                  {isSuperAdmin && (
                    <td className="py-3 pl-4 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          aria-label={`Edit ${attr.name}`}
                          onClick={() => openEdit(attr)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          aria-label={`Delete ${attr.name}`}
                          onClick={() => setDeleteTarget(attr)}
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
          aria-label={editing ? "Edit attribute" : "Add attribute"}
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-foreground">
                {editing ? "Edit attribute" : "Add attribute"}
              </h2>
              <Button type="button" variant="ghost" size="icon" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="attr-code">Code</Label>
                <Input
                  id="attr-code"
                  required
                  maxLength={64}
                  placeholder="ALPINE_VIEW"
                  value={form.code}
                  onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="attr-category">Category</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm((p) => ({ ...p, category: v as RoomAttributeCategory }))}
                >
                  <SelectTrigger id="attr-category" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {ATTRIBUTE_CATEGORY_LABELS[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="attr-name">Name</Label>
              <Input
                id="attr-name"
                required
                maxLength={120}
                placeholder="Alpine Panorama View"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-[1fr_84px] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="attr-price">Supplement price</Label>
                <Input
                  id="attr-price"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.supplementPrice}
                  onChange={(e) => setForm((p) => ({ ...p, supplementPrice: e.target.value }))}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="attr-currency">Currency</Label>
                <Input
                  id="attr-currency"
                  required
                  minLength={3}
                  maxLength={3}
                  value={form.currency}
                  onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value.toUpperCase() }))}
                  className="font-mono uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="attr-icon">Icon</Label>
                <Select
                  value={form.iconKey}
                  onValueChange={(v) => setForm((p) => ({ ...p, iconKey: v }))}
                >
                  <SelectTrigger id="attr-icon" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ATTRIBUTE_ICON_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex h-9 items-center gap-2 text-sm text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked }))}
                  className="h-4 w-4 rounded border-input"
                />
                Active
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="ds-3d-copper-btn border-0">
                {saving ? "Saving..." : editing ? "Save attribute" : "Create attribute"}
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
          aria-label="Delete attribute"
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 space-y-4 shadow-lg">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Delete {deleteTarget.name}?
            </h2>
            <p className="text-sm text-muted-foreground">
              This removes the feature from every room where it is currently assigned across all hotels.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={saving} onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button variant="destructive" disabled={saving} onClick={() => void handleDelete()}>
                {saving ? "Deleting..." : "Delete attribute"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
