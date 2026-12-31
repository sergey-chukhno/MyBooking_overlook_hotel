"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  AlertCircle,
  BedDouble,
  Building2,
  Check,
  Edit,
  Eye,
  History,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/components/auth-provider"
import { RoomAttributesPanel } from "@/components/admin/room-attributes-panel"
import { RoomConnectionsPanel } from "@/components/admin/room-connections-panel"
import { RoomGalleryManagerModal } from "@/components/admin/room-gallery-manager-modal"
import { VirtualSuitesPanel } from "@/components/admin/virtual-suites-panel"
import { StatusBadge, getStatusBadgeMeta } from "@/components/ds"
import { RoomStatusHistoryModal } from "@/components/room/room-status-history-modal"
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
  API_ENDPOINTS,
  apiClient,
  resolveOperationalStatus,
  roomMerchandisingApi,
  roomOperationalApi,
  type CreateRoomRequest,
  type OperationalRoomStatus,
  type PaginatedResponse,
  type Room,
  type RoomAttribute,
  type RoomPhoto,
  type UpdateRoomRequest,
} from "@/lib/api"
import { getRenderableGalleryPhotos, resolvePrimaryRoomImage } from "@/lib/hotel-media"
import { ATTRIBUTE_CATEGORY_LABELS, RoomAttributeIcon } from "@/lib/room-attribute-icons"
import { canManageRooms, isGlobalScopeRole, normalizeRoleForDisplay } from "@/lib/rbac"
import { cn } from "@/lib/utils"

type RoomAdminTab = "rooms" | "attributes" | "connections" | "virtual-suites"

const ROOM_ADMIN_TABS: { id: RoomAdminTab; label: string }[] = [
  { id: "rooms", label: "Rooms" },
  { id: "attributes", label: "Attributes" },
  { id: "connections", label: "Connections" },
  { id: "virtual-suites", label: "Virtual suites" },
]

function parseTab(raw: string | null): RoomAdminTab {
  if (raw === "attributes" || raw === "connections" || raw === "virtual-suites") return raw
  return "rooms"
}

interface RoomFormState {
  propertyPublicId: string
  number: string
  roomType: Room["roomType"]
  capacity: string
  price: string
  currency: string
  status: Room["status"]
  building: string
  wing: string
  floor: string
  areaSqm: string
  bedConfiguration: string
  description: string
}

const EMPTY_FORM: RoomFormState = {
  propertyPublicId: "",
  number: "",
  roomType: "DELUXE",
  capacity: "2",
  price: "",
  currency: "EUR",
  status: "AVAILABLE",
  building: "",
  wing: "",
  floor: "",
  areaSqm: "",
  bedConfiguration: "",
  description: "",
}

function formatPrice(price: number, currency?: string): string {
  const code = currency || "EUR"
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(price)
  } catch {
    return `${price.toFixed(2)} ${code}`
  }
}

function formatHierarchy(room: Room): string {
  const parts: string[] = []
  if (room.building) parts.push(room.building)
  if (room.wing) parts.push(room.wing)
  if (room.floor !== null && room.floor !== undefined) parts.push(`Floor ${room.floor}`)
  return parts.join(" · ")
}

function extractApiError(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const record = err as {
      detail?: string
      message?: string
      response?: { detail?: string; message?: string; data?: { message?: string } }
    }
    return (
      record.response?.detail ||
      record.response?.message ||
      record.response?.data?.message ||
      record.detail ||
      record.message ||
      fallback
    )
  }
  return fallback
}

const CURRENCY_RE = /^[A-Za-z]{3}$/
const INTEGER_RE = /^-?\d+$/
const AREA_SQM_RE = /^\d{1,4}(?:\.\d{1,2})?$/

function validateRoomFormFields(form: RoomFormState): string | null {
  const number = form.number.trim()
  if (!number || number.length > 20) {
    return "Room number must be between 1 and 20 characters."
  }
  const currency = form.currency.trim()
  if (!CURRENCY_RE.test(currency)) {
    return "Currency must be a 3-letter ISO code (e.g., EUR, USD, CHF)."
  }
  const capacity = Number.parseInt(form.capacity, 10)
  if (!INTEGER_RE.test(form.capacity.trim()) || capacity < 1 || capacity > 10) {
    return "Capacity must be a whole number between 1 and 10 guests."
  }
  const price = Number.parseFloat(form.price)
  if (!Number.isFinite(price) || price <= 0) {
    return "Nightly price must be greater than 0."
  }
  const floorRaw = form.floor.trim()
  if (floorRaw) {
    const floor = Number.parseInt(floorRaw, 10)
    if (!INTEGER_RE.test(floorRaw) || floor < -5 || floor > 200) {
      return "Floor must be a whole number between -5 and 200."
    }
  }
  const areaRaw = form.areaSqm.trim()
  if (areaRaw) {
    const area = Number.parseFloat(areaRaw)
    if (!AREA_SQM_RE.test(areaRaw) || !Number.isFinite(area) || area <= 0 || area > 9999.99) {
      return "Area (m²) must be between 0.01 and 9999.99 with at most 2 decimal places."
    }
  }
  return null
}

function parseOptionalInt(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isFinite(parsed) ? parsed : null
}

const STANDARD_TRANSITION_PAIRS = new Set([
  "VD->VC",
  "OD->OC",
  "VC->INS",
  "INS->OC",
  "OC->VD",
  "OD->VD",
  "OC->OD",
  "OOO->VD",
  "OOS->VD",
])

function isSuperAdminOverride(
  role: string,
  from: OperationalRoomStatus,
  to: OperationalRoomStatus,
): boolean {
  return (
    role === "SUPER_ADMIN" &&
    to !== "OOO" &&
    to !== "OOS" &&
    !STANDARD_TRANSITION_PAIRS.has(`${from}->${to}`)
  )
}

function parseOptionalFloat(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number.parseFloat(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

export function RoomManagement() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const activeTab = parseTab(searchParams.get("tab"))

  const { user, properties, activePropertyPublicId } = useAuth()
  const canonicalRole = normalizeRoleForDisplay(user?.role)
  const canMutateRooms = canManageRooms(user?.role)
  const canManageMerchandising =
    canonicalRole === "SUPER_ADMIN" || canonicalRole === "PROPERTY_MANAGER"
  const isGlobalRole = isGlobalScopeRole(user?.role)
  const canChangeOperationalStatus =
    canonicalRole === "SUPER_ADMIN" || canonicalRole === "PROPERTY_MANAGER"
  const canViewStatusHistory =
    canonicalRole === "SUPER_ADMIN" ||
    canonicalRole === "PROPERTY_MANAGER" ||
    canonicalRole === "AUDITOR"

  const [rooms, setRooms] = useState<Room[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [showAllProperties, setShowAllProperties] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedType, setSelectedType] = useState<string>("all")
  const [selectedStatus, setSelectedStatus] = useState<string>("all")
  const [selectedBuilding, setSelectedBuilding] = useState<string>("all")
  const [selectedFloor, setSelectedFloor] = useState<string>("all")

  const [showCreateForm, setShowCreateForm] = useState(false)
  const [showEditForm, setShowEditForm] = useState(false)
  const [showViewModal, setShowViewModal] = useState(false)
  const [historyRoom, setHistoryRoom] = useState<Room | null>(null)
  const [galleryRoom, setGalleryRoom] = useState<Room | null>(null)
  const [statusModalRoom, setStatusModalRoom] = useState<Room | null>(null)
  const [statusTarget, setStatusTarget] = useState<OperationalRoomStatus>("INS")
  const [statusReason, setStatusReason] = useState("")
  const [statusNotes, setStatusNotes] = useState("")
  const [runningRollover, setRunningRollover] = useState(false)
  const [confirmRestoreRoom, setConfirmRestoreRoom] = useState<Room | null>(null)
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // ABS Feature assignment modal state
  const [featuresRoom, setFeaturesRoom] = useState<Room | null>(null)
  const [attributeCatalog, setAttributeCatalog] = useState<RoomAttribute[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [selectedAttrCodes, setSelectedAttrCodes] = useState<string[]>([])
  const [savingFeatures, setSavingFeatures] = useState(false)

  const [createForm, setCreateForm] = useState<RoomFormState>(EMPTY_FORM)
  const [editForm, setEditForm] = useState<RoomFormState>(EMPTY_FORM)

  const setActiveTab = useCallback(
    (tab: RoomAdminTab) => {
      const qs = new URLSearchParams(searchParams.toString())
      if (tab === "rooms") {
        qs.delete("tab")
      } else {
        qs.set("tab", tab)
      }
      const query = qs.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [pathname, router, searchParams],
  )

  const openFeaturesModal = async (room: Room) => {
    setFeaturesRoom(room)
    setSelectedAttrCodes((room.attributes ?? []).map((a) => a.code))
    setCatalogLoading(true)
    try {
      const list = await roomMerchandisingApi.listAttributes(false)
      const activeList = Array.isArray(list) ? list : []
      setAttributeCatalog(activeList)
      const activeCodes = new Set(activeList.map((a) => a.code))
      setSelectedAttrCodes((prev) => prev.filter((code) => activeCodes.has(code)))
    } catch (err) {
      toast.error("Unable to load suite attributes", {
        description: extractApiError(err, "Please try again."),
      })
      setAttributeCatalog([])
    } finally {
      setCatalogLoading(false)
    }
  }

  const toggleAttributeCode = (code: string) => {
    setSelectedAttrCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    )
  }

  const handleSaveFeatures = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!featuresRoom || savingFeatures) return
    setSavingFeatures(true)
    try {
      const updated = await roomMerchandisingApi.replaceRoomAttributes(
        featuresRoom.publicId,
        selectedAttrCodes,
      )
      setRooms((prev) =>
        prev.map((r) =>
          r.publicId === featuresRoom.publicId ? { ...r, attributes: updated } : r,
        ),
      )
      toast.success(`Updated features for Room ${featuresRoom.number}`)
      setFeaturesRoom(null)
    } catch (err) {
      toast.error(`Failed to update features for Room ${featuresRoom.number}`, {
        description: extractApiError(err, "Please try again."),
      })
    } finally {
      setSavingFeatures(false)
    }
  }

  const resolvedPropertyQuery = useMemo(() => {
    if (!isGlobalRole) return null
    return showAllProperties ? null : activePropertyPublicId
  }, [activePropertyPublicId, isGlobalRole, showAllProperties])

  const rolloverPropertyId = isGlobalRole
    ? showAllProperties
      ? null
      : activePropertyPublicId
    : activePropertyPublicId
  const rolloverProperty = properties.find((p) => p.publicId === rolloverPropertyId) ?? null
  const canRunRolloverNow = isGlobalRole
    ? Boolean(rolloverPropertyId)
    : properties.length <= 1 || Boolean(rolloverPropertyId)

  const fetchRooms = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const qs = new URLSearchParams({ size: "200" })
      if (isGlobalRole && resolvedPropertyQuery) {
        qs.set("propertyPublicId", resolvedPropertyQuery)
      }
      const response = await apiClient.get<PaginatedResponse<Room> | Room[]>(
        `/rooms/employee/search?${qs.toString()}`,
      )
      const list = Array.isArray(response) ? response : response.content ?? []
      setRooms(list)
    } catch (err) {
      setError(extractApiError(err, "Unable to load suite inventory from the backend."))
      setRooms([])
    } finally {
      setLoading(false)
    }
  }, [isGlobalRole, resolvedPropertyQuery])

  useEffect(() => {
    void fetchRooms()
  }, [fetchRooms])

  const buildingOptions = useMemo(() => {
    const set = new Set<string>()
    for (const r of rooms) {
      if (r.building) set.add(r.building)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [rooms])

  const floorOptions = useMemo(() => {
    const set = new Set<number>()
    for (const r of rooms) {
      if (r.floor !== null && r.floor !== undefined) set.add(r.floor)
    }
    return Array.from(set).sort((a, b) => a - b)
  }, [rooms])

  const effectiveBuilding =
    selectedBuilding !== "all" && buildingOptions.includes(selectedBuilding)
      ? selectedBuilding
      : "all"

  const effectiveFloor =
    selectedFloor !== "all" && floorOptions.some((f) => String(f) === selectedFloor)
      ? selectedFloor
      : "all"

  const filteredRooms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return rooms.filter((room) => {
      if (selectedType !== "all" && room.roomType !== selectedType) return false
      if (selectedStatus !== "all" && resolveOperationalStatus(room) !== selectedStatus) return false
      if (effectiveBuilding !== "all" && room.building !== effectiveBuilding) return false
      if (effectiveFloor !== "all" && String(room.floor ?? "") !== effectiveFloor) return false
      if (!q) return true
      return (
        room.number.toLowerCase().includes(q) ||
        (room.description ?? "").toLowerCase().includes(q) ||
        (room.building ?? "").toLowerCase().includes(q) ||
        (room.wing ?? "").toLowerCase().includes(q) ||
        (room.bedConfiguration ?? "").toLowerCase().includes(q) ||
        (room.propertyCode ?? "").toLowerCase().includes(q)
      )
    })
  }, [effectiveBuilding, effectiveFloor, rooms, searchTerm, selectedStatus, selectedType])

  const openCreateModal = () => {
    const defaultProp =
      (resolvedPropertyQuery && properties.some((p) => p.publicId === resolvedPropertyQuery)
        ? resolvedPropertyQuery
        : properties[0]?.publicId) ?? ""
    const defaultCurrency =
      properties.find((p) => p.publicId === defaultProp)?.currency ?? "EUR"
    setCreateForm({
      ...EMPTY_FORM,
      propertyPublicId: defaultProp,
      currency: defaultCurrency,
    })
    setShowCreateForm(true)
  }

  const openEditModal = (room: Room) => {
    setSelectedRoom(room)
    setEditForm({
      propertyPublicId: room.propertyPublicId ?? "",
      number: room.number,
      roomType: room.roomType,
      capacity: String(room.capacity),
      price: String(room.price),
      currency: room.currency,
      status: room.status,
      building: room.building ?? "",
      wing: room.wing ?? "",
      floor: room.floor !== null && room.floor !== undefined ? String(room.floor) : "",
      areaSqm: room.areaSqm !== null && room.areaSqm !== undefined ? String(room.areaSqm) : "",
      bedConfiguration: room.bedConfiguration ?? "",
      description: room.description ?? "",
    })
    setShowEditForm(true)
  }

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    if (isGlobalRole && properties.length > 1 && !createForm.propertyPublicId) {
      toast.error("Please select a property for this room.")
      return
    }
    const validationError = validateRoomFormFields(createForm)
    if (validationError) {
      toast.error(validationError)
      return
    }
    const price = Number.parseFloat(createForm.price)
    const capacity = Number.parseInt(createForm.capacity, 10)

    const payload: CreateRoomRequest = {
      propertyPublicId: isGlobalRole ? createForm.propertyPublicId || undefined : undefined,
      number: createForm.number.trim(),
      roomType: createForm.roomType,
      capacity,
      price,
      currency: createForm.currency.trim().toUpperCase(),
      description: createForm.description.trim() || undefined,
      building: createForm.building.trim() || undefined,
      wing: createForm.wing.trim() || undefined,
      floor: parseOptionalInt(createForm.floor) ?? undefined,
      areaSqm: parseOptionalFloat(createForm.areaSqm) ?? undefined,
      bedConfiguration: createForm.bedConfiguration.trim() || undefined,
    }

    setSubmitting(true)
    try {
      const created = await apiClient.post<Room>(API_ENDPOINTS.ADMIN_ROOMS.CREATE, payload)
      toast.success(`Room ${created.number} created`, {
        description: created.propertyCode
          ? `Added to ${created.propertyCode}${created.building ? ` · ${created.building}` : ""}.`
          : undefined,
      })
      setShowCreateForm(false)
      await fetchRooms()
    } catch (err) {
      toast.error("Failed to create room", {
        description: extractApiError(err, "Check room details and uniqueness within this property."),
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleUpdateRoom = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting || !selectedRoom) return
    const validationError = validateRoomFormFields(editForm)
    if (validationError) {
      toast.error(validationError)
      return
    }
    const price = Number.parseFloat(editForm.price)
    const capacity = Number.parseInt(editForm.capacity, 10)

    // Explicit null clears optional hierarchy fields (paired with updateRoomWithPatch)
    const payload: UpdateRoomRequest = {
      number: editForm.number.trim(),
      roomType: editForm.roomType,
      capacity,
      price,
      currency: editForm.currency.trim().toUpperCase(),
      status: selectedRoom.status,
      description: editForm.description.trim() || undefined,
      building: editForm.building.trim() || null,
      wing: editForm.wing.trim() || null,
      floor: parseOptionalInt(editForm.floor),
      areaSqm: parseOptionalFloat(editForm.areaSqm),
      bedConfiguration: editForm.bedConfiguration.trim() || null,
    }

    setSubmitting(true)
    try {
      const updated = await apiClient.put<Room>(
        API_ENDPOINTS.ADMIN_ROOMS.UPDATE(selectedRoom.publicId),
        payload,
      )
      toast.success(`Room ${updated.number} updated`)
      setShowEditForm(false)
      setSelectedRoom(null)
      await fetchRooms()
    } catch (err) {
      toast.error("Failed to update room", {
        description: extractApiError(err, "Please verify the updated room details."),
      })
    } finally {
      setSubmitting(false)
    }
  }

  const executeRestoreRoom = async () => {
    if (!confirmRestoreRoom || submitting) return
    setSubmitting(true)
    try {
      await roomOperationalApi.transitionStatus(confirmRestoreRoom.publicId, {
        newOperationalStatus: "VD",
        reason: "Restored from Out of Service for housekeeping turnover",
      })
      toast.success(`Room ${confirmRestoreRoom.number} restored → VD (Vacant Dirty)`)
      setConfirmRestoreRoom(null)
      await fetchRooms()
    } catch (err) {
      toast.error(`Unable to restore Room ${confirmRestoreRoom.number}`, {
        description: extractApiError(err, "Please try again."),
      })
    } finally {
      setSubmitting(false)
    }
  }

  const openStatusModal = (room: Room, preferredTarget?: OperationalRoomStatus) => {
    const allowed = (room.allowedNextStatuses ?? []) as OperationalRoomStatus[]
    if (allowed.length === 0) return
    const initialTarget =
      preferredTarget && allowed.includes(preferredTarget) ? preferredTarget : allowed[0]
    setStatusModalRoom(room)
    setStatusTarget(initialTarget)
    setStatusReason("")
    setStatusNotes("")
  }

  const isStatusReasonMandatory = useMemo(() => {
    if (!statusModalRoom) return false
    if (statusTarget === "OOO" || statusTarget === "OOS") return true
    return isSuperAdminOverride(canonicalRole, resolveOperationalStatus(statusModalRoom), statusTarget)
  }, [canonicalRole, statusModalRoom, statusTarget])

  const handleStatusModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!statusModalRoom || submitting) return
    const currentOp = resolveOperationalStatus(statusModalRoom)
    if (!statusTarget || statusTarget === currentOp) return
    const trimmedReason = statusReason.trim()
    if (isStatusReasonMandatory && !trimmedReason) {
      toast.error("A reason is required for holds and emergency overrides.")
      return
    }
    setSubmitting(true)
    try {
      await roomOperationalApi.transitionStatus(statusModalRoom.publicId, {
        newOperationalStatus: statusTarget,
        reason: trimmedReason || undefined,
        notes: statusNotes.trim() || undefined,
      })
      toast.success(`Room ${statusModalRoom.number} → ${statusTarget}`)
      setStatusModalRoom(null)
      await fetchRooms()
    } catch (err) {
      toast.error(`Failed to transition Room ${statusModalRoom.number}`, {
        description: extractApiError(err, "Transition rejected by operational state machine."),
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleRunNightAuditRollover = async () => {
    if (runningRollover || !canRunRolloverNow) return
    setRunningRollover(true)
    try {
      const targetProp = rolloverPropertyId
      const res = await roomOperationalApi.runStayoverRollover(
        targetProp,
        "Supervised manual stayover rollover (OC -> OD)",
      )
      const propLabel = rolloverProperty?.code ? ` (${rolloverProperty.code})` : ""
      toast.success(
        res.transitionedCount > 0
          ? `Night Audit Rollover${propLabel}: ${res.transitionedCount} suite(s) moved OC → OD`
          : `Night Audit Rollover${propLabel}: no Occupied Clean (OC) suites to roll over`,
      )
      await fetchRooms()
    } catch (err) {
      toast.error("Night Audit rollover failed", {
        description: extractApiError(err, "Unable to execute stayover rollover."),
      })
    } finally {
      setRunningRollover(false)
    }
  }

  const clearFilters = () => {
    setSearchTerm("")
    setSelectedType("all")
    setSelectedStatus("all")
    setSelectedBuilding("all")
    setSelectedFloor("all")
  }

  const hasFilters =
    Boolean(searchTerm) ||
    selectedType !== "all" ||
    selectedStatus !== "all" ||
    effectiveBuilding !== "all" ||
    effectiveFloor !== "all"

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-copper)]">
            Multi-Property Inventory
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">
            Room Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage suites by property, building, wing, floor, capacity, and nightly rate
          </p>
        </div>
        {activeTab === "rooms" && (
          <div className="flex flex-wrap items-center gap-2">
            {canChangeOperationalStatus && (
              <Button
                variant="outline"
                disabled={runningRollover || !canRunRolloverNow}
                onClick={() => void handleRunNightAuditRollover()}
                className="rounded-xl whitespace-nowrap hover:bg-muted hover:text-foreground"
                title={
                  !canRunRolloverNow
                    ? "Select a specific property to run OC→OD rollover"
                    : `Roll all in-house OC suites in ${rolloverProperty?.code ?? "your property"} to OD for stayover housekeeping`
                }
              >
                <RefreshCw
                  className={cn(
                    "h-4 w-4 mr-2 text-[var(--accent-copper)]",
                    runningRollover && "animate-spin",
                  )}
                />
                {runningRollover ? "Rolling over..." : "Stayover Rollover"}
              </Button>
            )}
            {canMutateRooms && (
              <Button
                onClick={openCreateModal}
                className="ds-3d-copper-btn rounded-xl border-0 font-semibold"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Room
              </Button>
            )}
          </div>
        )}
      </div>

      {/* URL-synced Section Tabs + Global "All hotels" Toggle Pill */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border">
        <div
          role="tablist"
          aria-label="Room management sections"
          className="flex items-center gap-1 overflow-x-auto overflow-y-hidden"
        >
          {ROOM_ADMIN_TABS.map((tab) => {
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap",
                  isActive
                    ? "border-[var(--accent-copper)] text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {isGlobalRole && properties.length > 1 && activeTab !== "attributes" && (
          <div className="pb-2">
            <button
              type="button"
              aria-pressed={showAllProperties}
              onClick={() => setShowAllProperties((prev) => !prev)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap",
                showAllProperties
                  ? "border-[var(--accent-copper)]/60 bg-[var(--accent-copper)]/15 text-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
              title="Toggle between the active top-bar hotel and all hotels"
            >
              <Building2 className="h-3.5 w-3.5" />
              All hotels
            </button>
          </div>
        )}
      </div>

      {activeTab === "attributes" && <RoomAttributesPanel />}

      {activeTab === "connections" && (
        <RoomConnectionsPanel
          rooms={rooms}
          roomsLoading={loading}
          canEdit={canManageMerchandising}
        />
      )}

      {activeTab === "virtual-suites" && (
        <VirtualSuitesPanel
          rooms={rooms}
          propertyPublicId={isGlobalRole ? resolvedPropertyQuery : activePropertyPublicId}
          canEdit={canManageMerchandising}
          isGlobalRole={isGlobalRole}
        />
      )}

      {activeTab === "rooms" && (
      <>
      {/* Filter Bar */}
      <div className="ds-3d-card rounded-[20px] p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="relative md:col-span-5">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search number, building, wing, bed..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 rounded-xl"
            />
          </div>

          <div className="md:col-span-3 min-w-0">
            <Select value={effectiveBuilding} onValueChange={setSelectedBuilding}>
              <SelectTrigger className="w-full min-w-0 overflow-hidden rounded-xl [&_[data-slot=select-value]]:truncate">
                <SelectValue placeholder="Building" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Buildings</SelectItem>
                {buildingOptions.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-2 min-w-0">
            <Select value={effectiveFloor} onValueChange={setSelectedFloor}>
              <SelectTrigger className="w-full min-w-0 overflow-hidden rounded-xl [&_[data-slot=select-value]]:truncate">
                <SelectValue placeholder="Floor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Floors</SelectItem>
                {floorOptions.map((f) => (
                  <SelectItem key={f} value={String(f)}>
                    Floor {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-2 min-w-0">
            <Select value={selectedType} onValueChange={setSelectedType}>
              <SelectTrigger className="w-full min-w-0 overflow-hidden rounded-xl [&_[data-slot=select-value]]:truncate">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="SINGLE">Single</SelectItem>
                <SelectItem value="DOUBLE">Double</SelectItem>
                <SelectItem value="DELUXE">Deluxe</SelectItem>
                <SelectItem value="FAMILY">Family</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["all", "INS", "VC", "VD", "OC", "OD", "OOO", "OOS"] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setSelectedStatus(status)}
                className={`rounded-full border px-3 py-1 font-mono text-[11px] font-medium transition-colors ${
                  selectedStatus === status
                    ? "border-[var(--accent-copper)]/60 bg-[var(--accent-copper)]/15 text-foreground"
                    : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                {status === "all" ? "All States" : status}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="font-mono tabular-nums">
              {filteredRooms.length} {filteredRooms.length === 1 ? "room" : "rooms"}
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-[var(--accent-copper)] hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="ds-3d-card flex flex-col items-center justify-center gap-3 rounded-[20px] p-10 text-center"
        >
          <AlertCircle className="h-6 w-6 text-rose-500" />
          <p className="text-sm font-semibold text-foreground">{error}</p>
          <Button variant="outline" size="sm" onClick={() => void fetchRooms()} className="rounded-xl">
            <RotateCcw className="h-4 w-4 mr-2" />
            Retry
          </Button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !error && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="ds-3d-card h-80 rounded-[22px] animate-pulse bg-muted/60" />
          ))}
        </div>
      )}

      {/* Rooms Grid */}
      {!loading && !error && filteredRooms.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredRooms.map((room) => {
            const hierarchy = formatHierarchy(room)
            return (
              <article
                key={room.publicId}
                className="ds-3d-card overflow-hidden rounded-[22px] flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="relative h-44 w-full bg-muted overflow-hidden">
                  <img
                    src={resolvePrimaryRoomImage(room)}
                    alt={`Room ${room.number}`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  {room.propertyCode && (
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/90 backdrop-blur-sm px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                      <Building2 className="h-3 w-3 text-[var(--accent-copper)]" />
                      {room.propertyCode}
                    </span>
                  )}
                  {getRenderableGalleryPhotos(room.photos).length > 0 && (
                    <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/60 backdrop-blur-sm px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-white">
                      <ImageIcon className="h-3 w-3" />
                      {getRenderableGalleryPhotos(room.photos).length}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="font-display text-lg font-bold text-foreground truncate">
                          Room {room.number} · {room.roomType}
                        </h2>
                        {hierarchy && (
                          <p className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5 truncate">
                            <Layers className="h-3 w-3 shrink-0" />
                            {hierarchy}
                          </p>
                        )}
                      </div>
                      <StatusBadge status={resolveOperationalStatus(room)} showCode />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5">
                        <Users className="h-3 w-3" />
                        {room.capacity} {room.capacity === 1 ? "Guest" : "Guests"}
                      </span>
                      {room.areaSqm !== null && room.areaSqm !== undefined && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono tabular-nums">
                          <Maximize2 className="h-3 w-3" />
                          {room.areaSqm} m²
                        </span>
                      )}
                      {room.bedConfiguration && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5">
                          <BedDouble className="h-3 w-3" />
                          {room.bedConfiguration}
                        </span>
                      )}
                    </div>

                    {room.attributes && room.attributes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        {room.attributes.slice(0, 4).map((attr) => (
                          <span
                            key={attr.code}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5"
                          >
                            <RoomAttributeIcon iconKey={attr.iconKey} className="h-3 w-3 text-[var(--accent-copper)]" />
                            {attr.name}
                          </span>
                        ))}
                        {room.attributes.length > 4 && (
                          <span>+{room.attributes.length - 4} more</span>
                        )}
                      </div>
                    )}

                    {room.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{room.description}</p>
                    )}

                    <p className="font-mono text-xl font-bold tabular-nums text-foreground">
                      {formatPrice(room.price, room.currency)}
                      <span className="font-sans text-xs font-normal text-muted-foreground"> / night</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 rounded-xl"
                      onClick={() => {
                        setSelectedRoom(room)
                        setShowViewModal(true)
                      }}
                    >
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                      View
                    </Button>
                    {canChangeOperationalStatus && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-xl"
                        disabled={(room.allowedNextStatuses ?? []).length === 0}
                        title={
                          (room.allowedNextStatuses ?? []).length === 0
                            ? "No operational transitions available"
                            : "Transition 7-state operational status"
                        }
                        onClick={() => openStatusModal(room)}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 mr-1" />
                        Status
                      </Button>
                    )}
                    {canViewStatusHistory && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-xl"
                        title="View operational status audit timeline"
                        onClick={() => setHistoryRoom(room)}
                      >
                        <History className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl"
                      title={canManageMerchandising ? "Manage room photo gallery" : "Inspect room photo gallery"}
                      onClick={() => setGalleryRoom(room)}
                    >
                      <ImageIcon className="h-3.5 w-3.5 mr-1" />
                      Gallery
                    </Button>
                    {canManageMerchandising && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-lg"
                        title="Assign suite features"
                        onClick={() => void openFeaturesModal(room)}
                      >
                        <Tag className="h-3.5 w-3.5 mr-1" />
                        Features
                      </Button>
                    )}
                    {canMutateRooms && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-lg"
                        title="Edit room details and pricing"
                        onClick={() => openEditModal(room)}
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {canChangeOperationalStatus &&
                      (room.status === "OUT_OF_SERVICE" ? (
                        (room.allowedNextStatuses ?? []).includes("VD") && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl text-emerald-700 hover:text-emerald-700 dark:text-emerald-300"
                            title="Restore from hold to Vacant Dirty (VD)"
                            onClick={() => setConfirmRestoreRoom(room)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )
                      ) : (
                        (room.allowedNextStatuses ?? []).includes("OOO") && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl hover:text-destructive hover:border-destructive/40"
                            title="Flag Out of Order (OOO) with mandatory reason"
                            onClick={() => openStatusModal(room, "OOO")}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )
                      ))}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && filteredRooms.length === 0 && (
        <div className="ds-3d-card rounded-[22px] p-12 text-center space-y-3">
          <Building2 className="h-10 w-10 text-muted-foreground mx-auto" />
          <h3 className="font-display text-lg font-semibold text-foreground">No rooms found</h3>
          <p className="text-sm text-muted-foreground">
            {hasFilters
              ? "Try adjusting your property, building, floor, or status filters."
              : "No rooms have been added for this property yet."}
          </p>
          {hasFilters && (
            <Button variant="outline" size="sm" onClick={clearFilters} className="rounded-lg">
              Reset filters
            </Button>
          )}
        </div>
      )}
      </>
      )}

      {/* Create Room Modal */}
      {showCreateForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Add Room"
        >
          <form
            onSubmit={handleCreateRoom}
            className="ds-3d-card w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-[22px] p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-foreground">Add New Room</h2>
                <p className="text-xs text-muted-foreground">
                  Room numbers are unique within each property
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="rounded-xl"
                onClick={() => setShowCreateForm(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {isGlobalRole && properties.length > 1 && (
              <div className="space-y-1.5">
                <Label htmlFor="create-property">Property</Label>
                <Select
                  value={createForm.propertyPublicId}
                  onValueChange={(val) => {
                    const matched = properties.find((p) => p.publicId === val)
                    setCreateForm((prev) => ({
                      ...prev,
                      propertyPublicId: val,
                      currency: matched?.currency ?? prev.currency,
                    }))
                  }}
                >
                  <SelectTrigger id="create-property" className="w-full min-w-0 overflow-hidden rounded-xl [&_[data-slot=select-value]]:truncate">
                    <SelectValue placeholder="Select property" />
                  </SelectTrigger>
                  <SelectContent>
                    {properties.map((p) => (
                      <SelectItem key={p.publicId} value={p.publicId}>
                        {p.code} · {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="create-number">Room Number *</Label>
                <Input
                  id="create-number"
                  required
                  maxLength={20}
                  placeholder="101"
                  value={createForm.number}
                  onChange={(e) => setCreateForm((p) => ({ ...p, number: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="create-type">Room Type *</Label>
                <Select
                  value={createForm.roomType}
                  onValueChange={(val) =>
                    setCreateForm((p) => ({ ...p, roomType: val as Room["roomType"] }))
                  }
                >
                  <SelectTrigger id="create-type" className="w-full min-w-0 overflow-hidden rounded-xl [&_[data-slot=select-value]]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SINGLE">Single</SelectItem>
                    <SelectItem value="DOUBLE">Double</SelectItem>
                    <SelectItem value="DELUXE">Deluxe</SelectItem>
                    <SelectItem value="FAMILY">Family</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="create-capacity">Capacity (1–10) *</Label>
                <Input
                  id="create-capacity"
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={createForm.capacity}
                  onChange={(e) => setCreateForm((p) => ({ ...p, capacity: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
              <div className="grid grid-cols-[1fr_84px] gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="create-price">Nightly Price *</Label>
                  <Input
                    id="create-price"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={createForm.price}
                    onChange={(e) => setCreateForm((p) => ({ ...p, price: e.target.value }))}
                    className="rounded-xl font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="create-currency">CCY *</Label>
                  <Input
                    id="create-currency"
                    maxLength={3}
                    minLength={3}
                    required
                    value={createForm.currency}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, currency: e.target.value.toUpperCase() }))
                    }
                    className="rounded-xl font-mono uppercase"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="create-building">Building</Label>
                <Input
                  id="create-building"
                  maxLength={64}
                  placeholder="Main Lodge"
                  value={createForm.building}
                  onChange={(e) => setCreateForm((p) => ({ ...p, building: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="create-wing">Wing</Label>
                <Input
                  id="create-wing"
                  maxLength={64}
                  placeholder="West Terrace"
                  value={createForm.wing}
                  onChange={(e) => setCreateForm((p) => ({ ...p, wing: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="create-floor">Floor</Label>
                <Input
                  id="create-floor"
                  type="number"
                  min={-5}
                  max={200}
                  placeholder="2"
                  value={createForm.floor}
                  onChange={(e) => setCreateForm((p) => ({ ...p, floor: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="create-area">Area (m²)</Label>
                <Input
                  id="create-area"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="9999.99"
                  placeholder="44.50"
                  value={createForm.areaSqm}
                  onChange={(e) => setCreateForm((p) => ({ ...p, areaSqm: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="create-bed">Bed Configuration</Label>
              <Input
                id="create-bed"
                maxLength={100}
                placeholder="1 King Bed · 1 Sofa Bed"
                value={createForm.bedConfiguration}
                onChange={(e) => setCreateForm((p) => ({ ...p, bedConfiguration: e.target.value }))}
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="create-description">Description</Label>
              <textarea
                id="create-description"
                rows={3}
                maxLength={500}
                value={createForm.description}
                onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Panoramic alpine suite overlooking the valley..."
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1 rounded-xl"
                onClick={() => setShowCreateForm(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="flex-1 ds-3d-copper-btn rounded-xl border-0 font-semibold"
              >
                {submitting ? "Creating..." : "Create Room"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Room Modal */}
      {showEditForm && selectedRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Room"
        >
          <form
            onSubmit={handleUpdateRoom}
            className="ds-3d-card w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-[22px] p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Edit Room {selectedRoom.number}
                </h2>
                {selectedRoom.propertyCode && (
                  <p className="text-xs text-muted-foreground">
                    Property: <span className="font-mono font-semibold">{selectedRoom.propertyCode}</span>
                    {selectedRoom.propertyName ? ` · ${selectedRoom.propertyName}` : ""} (locked)
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="rounded-xl"
                onClick={() => setShowEditForm(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-number">Room Number *</Label>
                <Input
                  id="edit-number"
                  required
                  maxLength={20}
                  value={editForm.number}
                  onChange={(e) => setEditForm((p) => ({ ...p, number: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Operational Status (read-only)</Label>
                <div className="flex h-10 items-center rounded-xl border border-input bg-muted/40 px-3">
                  <StatusBadge status={resolveOperationalStatus(selectedRoom)} showCode />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Use the Status action on the room card for auditable 7-state operational transitions.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-type">Room Type *</Label>
                <Select
                  value={editForm.roomType}
                  onValueChange={(val) =>
                    setEditForm((p) => ({ ...p, roomType: val as Room["roomType"] }))
                  }
                >
                  <SelectTrigger id="edit-type" className="w-full min-w-0 overflow-hidden rounded-xl [&_[data-slot=select-value]]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SINGLE">Single</SelectItem>
                    <SelectItem value="DOUBLE">Double</SelectItem>
                    <SelectItem value="DELUXE">Deluxe</SelectItem>
                    <SelectItem value="FAMILY">Family</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-capacity">Capacity (1–10) *</Label>
                <Input
                  id="edit-capacity"
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={editForm.capacity}
                  onChange={(e) => setEditForm((p) => ({ ...p, capacity: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-price">Nightly Price *</Label>
                <Input
                  id="edit-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={editForm.price}
                  onChange={(e) => setEditForm((p) => ({ ...p, price: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-currency">Currency *</Label>
                <Input
                  id="edit-currency"
                  maxLength={3}
                  minLength={3}
                  required
                  value={editForm.currency}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, currency: e.target.value.toUpperCase() }))
                  }
                  className="rounded-xl font-mono uppercase"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-building">Building</Label>
                <Input
                  id="edit-building"
                  maxLength={64}
                  value={editForm.building}
                  onChange={(e) => setEditForm((p) => ({ ...p, building: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-wing">Wing</Label>
                <Input
                  id="edit-wing"
                  maxLength={64}
                  value={editForm.wing}
                  onChange={(e) => setEditForm((p) => ({ ...p, wing: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-floor">Floor</Label>
                <Input
                  id="edit-floor"
                  type="number"
                  min={-5}
                  max={200}
                  value={editForm.floor}
                  onChange={(e) => setEditForm((p) => ({ ...p, floor: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-area">Area (m²)</Label>
                <Input
                  id="edit-area"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="9999.99"
                  value={editForm.areaSqm}
                  onChange={(e) => setEditForm((p) => ({ ...p, areaSqm: e.target.value }))}
                  className="rounded-xl font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-bed">Bed Configuration</Label>
              <Input
                id="edit-bed"
                maxLength={100}
                value={editForm.bedConfiguration}
                onChange={(e) => setEditForm((p) => ({ ...p, bedConfiguration: e.target.value }))}
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-description">Description</Label>
              <textarea
                id="edit-description"
                rows={3}
                maxLength={500}
                value={editForm.description}
                onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1 rounded-xl"
                onClick={() => setShowEditForm(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="flex-1 ds-3d-copper-btn rounded-xl border-0 font-semibold"
              >
                {submitting ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* View Room Modal */}
      {showViewModal && selectedRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Suite Details"
        >
          <div className="ds-3d-card w-full max-w-lg overflow-hidden rounded-[22px]">
            <div className="relative h-52 bg-muted">
              <img
                src={resolvePrimaryRoomImage(selectedRoom)}
                alt={`Room ${selectedRoom.number}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute top-3 right-3 rounded-full bg-background/85 backdrop-blur-sm"
                onClick={() => setShowViewModal(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-foreground">
                    Room {selectedRoom.number} · {selectedRoom.roomType}
                  </h2>
                  {selectedRoom.propertyCode && (
                    <p className="text-xs text-muted-foreground">
                      {selectedRoom.propertyCode}
                      {selectedRoom.propertyName ? ` · ${selectedRoom.propertyName}` : ""}
                    </p>
                  )}
                </div>
                <StatusBadge status={resolveOperationalStatus(selectedRoom)} showCode />
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm rounded-2xl border border-border bg-muted/40 p-4">
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Building</p>
                  <p className="font-medium text-foreground">{selectedRoom.building || "—"}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Wing</p>
                  <p className="font-medium text-foreground">{selectedRoom.wing || "—"}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Floor</p>
                  <p className="font-mono font-medium text-foreground">
                    {selectedRoom.floor !== null && selectedRoom.floor !== undefined
                      ? `Floor ${selectedRoom.floor}`
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Area</p>
                  <p className="font-mono font-medium text-foreground">
                    {selectedRoom.areaSqm !== null && selectedRoom.areaSqm !== undefined
                      ? `${selectedRoom.areaSqm} m²`
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Bed Config</p>
                  <p className="font-medium text-foreground">
                    {selectedRoom.bedConfiguration || "—"}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Nightly Rate</p>
                  <p className="font-mono font-bold text-foreground">
                    {formatPrice(selectedRoom.price, selectedRoom.currency)}
                  </p>
                </div>
              </div>

              {selectedRoom.description && (
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {selectedRoom.description}
                </p>
              )}

              {selectedRoom.attributes && selectedRoom.attributes.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Suite features</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-foreground">
                    {selectedRoom.attributes.map((attr) => (
                      <span key={attr.code} className="inline-flex items-center gap-1.5">
                        <RoomAttributeIcon iconKey={attr.iconKey} className="h-3.5 w-3.5 text-muted-foreground" />
                        {attr.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  className="flex-1 rounded-lg"
                  onClick={() => {
                    const room = selectedRoom
                    setShowViewModal(false)
                    setGalleryRoom(room)
                  }}
                >
                  <ImageIcon className="h-3.5 w-3.5 mr-1.5" />
                  Gallery
                </Button>
                {canManageMerchandising && (
                  <Button
                    variant="outline"
                    className="flex-1 rounded-lg"
                    onClick={() => {
                      const room = selectedRoom
                      setShowViewModal(false)
                      void openFeaturesModal(room)
                    }}
                  >
                    <Tag className="h-3.5 w-3.5 mr-1.5" />
                    Features
                  </Button>
                )}
                {canViewStatusHistory && (
                  <Button
                    variant="outline"
                    className="flex-1 rounded-lg"
                    onClick={() => {
                      const room = selectedRoom
                      setShowViewModal(false)
                      setHistoryRoom(room)
                    }}
                  >
                    <History className="h-3.5 w-3.5 mr-1.5" />
                    Status history
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="flex-1 rounded-lg"
                  onClick={() => setShowViewModal(false)}
                >
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Supervised 7-State Operational Status / Override Modal */}
      {statusModalRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Transition Operational Status for Room ${statusModalRoom.number}`}
        >
          <form
            onSubmit={handleStatusModalSubmit}
            className="ds-3d-card w-full max-w-md rounded-[22px] p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-foreground">
                  Operational Status · Room {statusModalRoom.number}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Current: <span className="font-mono font-semibold">{resolveOperationalStatus(statusModalRoom)}</span>
                  {statusModalRoom.propertyCode ? ` · ${statusModalRoom.propertyCode}` : ""}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="rounded-xl"
                onClick={() => setStatusModalRoom(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="op-status-target">Target Operational Status *</Label>
              <Select
                value={statusTarget}
                onValueChange={(val) => setStatusTarget(val as OperationalRoomStatus)}
              >
                <SelectTrigger id="op-status-target" className="w-full rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {((statusModalRoom.allowedNextStatuses ?? []) as OperationalRoomStatus[]).map(
                    (code) => {
                      const fromCode = resolveOperationalStatus(statusModalRoom)
                      const label = getStatusBadgeMeta(code).label
                      const overrideSuffix = isSuperAdminOverride(canonicalRole, fromCode, code)
                        ? " (Override)"
                        : ""
                      return (
                        <SelectItem key={code} value={code}>
                          {code} · {label}
                          {overrideSuffix}
                        </SelectItem>
                      )
                    },
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="op-status-reason">
                Reason {isStatusReasonMandatory ? "*" : "(optional)"}
              </Label>
              <Input
                id="op-status-reason"
                maxLength={160}
                required={isStatusReasonMandatory}
                placeholder={
                  isStatusReasonMandatory
                    ? "Required for OOO/OOS holds and emergency overrides"
                    : "Optional transition note"
                }
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="op-status-notes">Notes (optional)</Label>
              <textarea
                id="op-status-notes"
                rows={2}
                maxLength={500}
                value={statusNotes}
                onChange={(e) => setStatusNotes(e.target.value)}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
                placeholder="Additional audit context..."
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1 rounded-xl"
                onClick={() => setStatusModalRoom(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  submitting ||
                  !statusTarget ||
                  statusTarget === resolveOperationalStatus(statusModalRoom) ||
                  (isStatusReasonMandatory && !statusReason.trim())
                }
                className="flex-1 ds-3d-copper-btn rounded-xl border-0 font-semibold"
              >
                {submitting ? "Updating..." : `Apply ${statusTarget}`}
              </Button>
            </div>
          </form>
        </div>
      )}

      <RoomStatusHistoryModal room={historyRoom} onClose={() => setHistoryRoom(null)} />

      <RoomGalleryManagerModal
        room={galleryRoom}
        canEdit={canManageMerchandising}
        onClose={() => setGalleryRoom(null)}
        onGalleryChanged={(roomPublicId, activePhotos) => {
          setRooms((prev) =>
            prev.map((r) => (r.publicId === roomPublicId ? { ...r, photos: activePhotos } : r)),
          )
          setSelectedRoom((prev) =>
            prev && prev.publicId === roomPublicId ? { ...prev, photos: activePhotos } : prev,
          )
        }}
      />

      {/* ABS Room Features Assignment Modal */}
      {featuresRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Assign features for Room ${featuresRoom.number}`}
        >
          <form
            onSubmit={handleSaveFeatures}
            className="ds-3d-card w-full max-w-lg max-h-[85vh] flex flex-col rounded-[22px] overflow-hidden"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-foreground">
                  Suite features for Room {featuresRoom.number}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Select attributes guests can filter by on the booking portal.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="rounded-lg"
                onClick={() => setFeaturesRoom(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2">
              {catalogLoading ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-11 rounded-lg bg-muted/60 animate-pulse" />
                  ))}
                </div>
              ) : attributeCatalog.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No active attributes exist yet. Ask a Super Admin to add features under the Attributes tab.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {attributeCatalog.map((attr) => {
                    const checked = selectedAttrCodes.includes(attr.code)
                    return (
                      <button
                        key={attr.code}
                        type="button"
                        onClick={() => toggleAttributeCode(attr.code)}
                        aria-pressed={checked}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                          checked
                            ? "border-[var(--accent-copper)] bg-[var(--accent-copper)]/10 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40",
                        )}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <RoomAttributeIcon iconKey={attr.iconKey} className="h-4 w-4 shrink-0" />
                          <span className="min-w-0">
                            <span className="block font-medium text-foreground truncate">
                              {attr.name}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {ATTRIBUTE_CATEGORY_LABELS[attr.category] ?? attr.category}
                            </span>
                          </span>
                        </span>
                        {checked && <Check className="h-4 w-4 shrink-0 text-[var(--accent-copper)]" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border px-6 py-4">
              <span className="text-xs text-muted-foreground tabular-nums">
                {selectedAttrCodes.length} selected
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-lg"
                  disabled={savingFeatures}
                  onClick={() => setFeaturesRoom(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingFeatures || catalogLoading}
                  className="ds-3d-copper-btn rounded-lg border-0 font-semibold"
                >
                  {savingFeatures ? "Saving..." : "Save features"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Modal (Restore from Hold → VD) */}
      {confirmRestoreRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Restore Room to Vacant Dirty"
        >
          <div className="ds-3d-card w-full max-w-md rounded-[22px] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-foreground">
              Restore Room {confirmRestoreRoom.number} to VD?
            </h2>
            <p className="text-sm text-muted-foreground">
              This clears the Out of Order / Out of Service hold and transitions the room to Vacant
              Dirty (VD) for housekeeping turnover and inspection before guest check-in.
            </p>
            <div className="flex gap-2.5 pt-2">
              <Button
                variant="outline"
                className="flex-1 rounded-xl"
                disabled={submitting}
                onClick={() => setConfirmRestoreRoom(null)}
              >
                Cancel
              </Button>
              <Button
                disabled={submitting}
                onClick={() => void executeRestoreRoom()}
                className="flex-1 ds-3d-copper-btn rounded-xl border-0 font-semibold"
              >
                {submitting ? "Restoring..." : "Restore → VD"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
