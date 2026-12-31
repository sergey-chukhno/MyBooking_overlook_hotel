"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  BedDouble,
  Building2,
  CalendarDays,
  Camera,
  DollarSign,
  Layers,
  Maximize2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Users,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import { SuiteBookingSheet } from "@/components/guest/suite-booking-sheet"
import {
  API_ENDPOINTS,
  apiClient,
  roomMerchandisingApi,
  type PaginatedResponse,
  type PropertySummary,
  type Room,
  type RoomAttribute,
  type VirtualSuite,
} from "@/lib/api"
import { getRenderableGalleryPhotos, resolvePrimaryRoomImage } from "@/lib/hotel-media"
import { RoomAttributeIcon } from "@/lib/room-attribute-icons"
import { cn } from "@/lib/utils"

const SUITE_TYPE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "SINGLE", label: "Single" },
  { value: "DOUBLE", label: "Double" },
  { value: "DELUXE", label: "Deluxe" },
  { value: "FAMILY", label: "Family" },
] as const

function formatNightlyRate(price: number, currency?: string): string {
  const code = currency || "USD"
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(price)
  } catch {
    return `${price} ${code}`
  }
}

function suiteTitle(room: Room): string {
  return room.roomType === "DELUXE" || room.roomType === "FAMILY"
    ? `Suite ${room.number} · ${room.roomType}`
    : `Room ${room.number} · ${room.roomType}`
}

function formatSuiteHierarchy(room: Room): string {
  const parts: string[] = []
  if (room.building) parts.push(room.building)
  if (room.floor !== null && room.floor !== undefined) parts.push(`Floor ${room.floor}`)
  return parts.join(" · ")
}

function parseAttributesParam(raw: string | null): string[] {
  if (!raw) return []
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean),
    ),
  )
}

function formatSuiteComponents(components: VirtualSuite["components"]): string {
  if (components.length === 2) {
    return `Room ${components[0].number} and Room ${components[1].number}`
  }
  return `Rooms ${components.map((c) => c.number).join(", ")}`
}

export function RoomSearch() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const requestSeqRef = useRef(0)

  const [properties, setProperties] = useState<PropertySummary[]>([])
  const [attributeOptions, setAttributeOptions] = useState<RoomAttribute[]>([])
  const [virtualSuites, setVirtualSuites] = useState<VirtualSuite[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false)
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null)
  const [appliedDates, setAppliedDates] = useState<{ checkIn: string; checkOut: string } | null>(null)

  const [filters, setFilters] = useState({
    propertyPublicId: searchParams.get("propertyPublicId") ?? "all",
    building: searchParams.get("building") ?? "",
    floor: searchParams.get("floor") ?? "",
    checkIn: searchParams.get("checkIn") ?? "",
    checkOut: searchParams.get("checkOut") ?? "",
    guests: Number(searchParams.get("guests")) || 1,
    roomType: searchParams.get("roomType") ?? "all",
    maxPrice: searchParams.get("maxPrice") ?? "",
    attributes: parseAttributesParam(searchParams.get("attributes")),
  })

  useEffect(() => {
    let active = true
    apiClient
      .get<PropertySummary[]>("/properties")
      .then((list) => {
        if (active && Array.isArray(list)) {
          setProperties(list.filter((p) => p.active !== false))
        }
      })
      .catch(() => {
        if (active) setProperties([])
      })
    roomMerchandisingApi
      .listAttributes(false)
      .then((list) => {
        if (active && Array.isArray(list)) {
          setAttributeOptions(list.filter((a) => a.active))
        }
      })
      .catch(() => {
        if (active) setAttributeOptions([])
      })
    return () => {
      active = false
    }
  }, [])

  const syncUrlParams = useCallback(
    (activeFilters: typeof filters) => {
      const qs = new URLSearchParams()
      if (activeFilters.propertyPublicId && activeFilters.propertyPublicId !== "all") {
        qs.set("propertyPublicId", activeFilters.propertyPublicId)
      }
      if (activeFilters.building.trim()) qs.set("building", activeFilters.building.trim())
      if (activeFilters.floor.trim()) qs.set("floor", activeFilters.floor.trim())
      if (activeFilters.checkIn) qs.set("checkIn", activeFilters.checkIn)
      if (activeFilters.checkOut) qs.set("checkOut", activeFilters.checkOut)
      if (activeFilters.guests > 1) qs.set("guests", String(activeFilters.guests))
      if (activeFilters.roomType && activeFilters.roomType !== "all") {
        qs.set("roomType", activeFilters.roomType)
      }
      if (activeFilters.maxPrice) qs.set("maxPrice", activeFilters.maxPrice)
      if (activeFilters.attributes.length > 0) {
        qs.set("attributes", activeFilters.attributes.join(","))
      }
      const query = qs.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [pathname, router],
  )

  const fetchRooms = useCallback(async (activeFilters: typeof filters) => {
    const seq = ++requestSeqRef.current
    setLoading(true)
    setError(null)
    try {
      const hasBothDates = Boolean(activeFilters.checkIn && activeFilters.checkOut)
      const validDates = hasBothDates && activeFilters.checkOut > activeFilters.checkIn
      if (hasBothDates && !validDates) {
        toast.error("Check-out date must be after check-in date.")
        setAppliedDates(null)
        setLoading(false)
        return
      }
      if ((activeFilters.checkIn && !activeFilters.checkOut) || (!activeFilters.checkIn && activeFilters.checkOut)) {
        toast.info("Select both check-in and check-out dates to check live availability.")
      }

      const qs = new URLSearchParams()
      if (activeFilters.propertyPublicId && activeFilters.propertyPublicId !== "all") {
        qs.set("propertyPublicId", activeFilters.propertyPublicId)
      }
      if (activeFilters.building.trim()) {
        qs.set("building", activeFilters.building.trim())
      }
      if (activeFilters.floor.trim()) {
        qs.set("floor", activeFilters.floor.trim())
      }
      if (validDates) {
        qs.set("checkIn", activeFilters.checkIn)
        qs.set("checkOut", activeFilters.checkOut)
      }
      if (activeFilters.guests > 1) {
        qs.set("minCapacity", String(activeFilters.guests))
      }
      if (activeFilters.roomType && activeFilters.roomType !== "all") {
        qs.set("roomType", activeFilters.roomType)
      }
      if (activeFilters.maxPrice) {
        qs.set("maxPrice", activeFilters.maxPrice)
      }
      if (activeFilters.attributes.length > 0) {
        qs.set("attributes", activeFilters.attributes.join(","))
      }
      qs.set("size", "50")

      const endpoint = qs.toString()
        ? `${API_ENDPOINTS.ROOMS.SEARCH}?${qs.toString()}`
        : API_ENDPOINTS.ROOMS.SEARCH

      const [response, suitesResponse] = await Promise.all([
        apiClient.get<PaginatedResponse<Room> | Room[]>(endpoint),
        roomMerchandisingApi
          .listVirtualSuites({
            propertyPublicId:
              activeFilters.propertyPublicId !== "all"
                ? activeFilters.propertyPublicId
                : undefined,
            checkIn: validDates ? activeFilters.checkIn : undefined,
            checkOut: validDates ? activeFilters.checkOut : undefined,
            minCapacity: activeFilters.guests > 1 ? activeFilters.guests : undefined,
          })
          .catch(() => [] as VirtualSuite[]),
      ])

      if (seq !== requestSeqRef.current) return

      const list = Array.isArray(response) ? response : response.content ?? []
      const parsedMax = activeFilters.maxPrice ? Number.parseFloat(activeFilters.maxPrice) : Number.NaN
      const hasMaxPrice = Number.isFinite(parsedMax)

      let available = list.filter((room) => room.status !== "OUT_OF_SERVICE")
      if (hasMaxPrice) {
        available = available.filter((room) => room.price <= parsedMax)
      }
      if (activeFilters.roomType !== "all") {
        available = available.filter((room) => room.roomType === activeFilters.roomType)
      }
      if (activeFilters.guests > 1) {
        available = available.filter((room) => room.capacity >= activeFilters.guests)
      }
      let filteredSuites = Array.isArray(suitesResponse) ? suitesResponse : []
      if (hasMaxPrice) {
        filteredSuites = filteredSuites.filter((suite) => suite.price <= parsedMax)
      }
      setRooms(available)
      setVirtualSuites(filteredSuites)
      setAppliedDates(validDates ? { checkIn: activeFilters.checkIn, checkOut: activeFilters.checkOut } : null)
    } catch (err) {
      if (seq !== requestSeqRef.current) return
      console.error("Failed to fetch rooms:", err)
      setError("Unable to load suites from the hotel catalog right now.")
      setRooms([])
      setVirtualSuites([])
      setAppliedDates(null)
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    void fetchRooms(filters)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchRooms])

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault()
    setFilterDrawerOpen(false)
    syncUrlParams(filters)
    void fetchRooms(filters)
  }

  const handleTypePillClick = (value: string) => {
    const next = { ...filters, roomType: value }
    setFilters(next)
    syncUrlParams(next)
    void fetchRooms(next)
  }

  const handlePropertyPillClick = (propertyPublicId: string) => {
    const next = { ...filters, propertyPublicId }
    setFilters(next)
    syncUrlParams(next)
    void fetchRooms(next)
  }

  const handleToggleAttribute = (code: string) => {
    const nextAttributes = filters.attributes.includes(code)
      ? filters.attributes.filter((item) => item !== code)
      : [...filters.attributes, code]
    const next = { ...filters, attributes: nextAttributes }
    setFilters(next)
    syncUrlParams(next)
    void fetchRooms(next)
  }

  const handleReset = () => {
    const cleared = {
      propertyPublicId: "all",
      building: "",
      floor: "",
      checkIn: "",
      checkOut: "",
      guests: 1,
      roomType: "all",
      maxPrice: "",
      attributes: [] as string[],
    }
    setFilters(cleared)
    setFilterDrawerOpen(false)
    syncUrlParams(cleared)
    void fetchRooms(cleared)
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Desktop Recessed 5-Field Floating Search Pill */}
      <form
        onSubmit={handleSubmit}
        className="hidden md:block ds-3d-card rounded-full p-2.5"
      >
        <div className="grid grid-cols-[1fr_1fr_0.7fr_0.85fr_0.75fr_auto] gap-2 items-center">
          <div className="flex items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-3.5 py-1.5">
            <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
            <div className="min-w-0 flex-1">
              <label htmlFor="search-checkin" className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Check-in
              </label>
              <Input
                id="search-checkin"
                type="date"
                value={filters.checkIn}
                onChange={(e) => setFilters((prev) => ({ ...prev, checkIn: e.target.value }))}
                className="h-5 border-0 bg-transparent p-0 font-mono text-xs focus-visible:ring-0"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-3.5 py-1.5">
            <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
            <div className="min-w-0 flex-1">
              <label htmlFor="search-checkout" className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Check-out
              </label>
              <Input
                id="search-checkout"
                type="date"
                value={filters.checkOut}
                min={filters.checkIn || undefined}
                onChange={(e) => setFilters((prev) => ({ ...prev, checkOut: e.target.value }))}
                className="h-5 border-0 bg-transparent p-0 font-mono text-xs focus-visible:ring-0"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-3.5 py-1.5">
            <Users className="h-4 w-4 text-muted-foreground shrink-0" />
            <div className="min-w-0 flex-1">
              <label htmlFor="search-guests" className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Guests
              </label>
              <Select
                value={String(filters.guests)}
                onValueChange={(val) => setFilters((prev) => ({ ...prev, guests: Number(val) }))}
              >
                <SelectTrigger id="search-guests" className="h-5 border-0 bg-transparent p-0 font-mono text-xs shadow-none focus:ring-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1</SelectItem>
                  <SelectItem value="2">2</SelectItem>
                  <SelectItem value="3">3</SelectItem>
                  <SelectItem value="4">4</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-full border border-border/70 bg-muted/40 px-3.5 py-1.5">
            <label htmlFor="search-type" className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Suite Type
            </label>
            <Select
              value={filters.roomType}
              onValueChange={(val) => setFilters((prev) => ({ ...prev, roomType: val }))}
            >
              <SelectTrigger id="search-type" className="h-5 border-0 bg-transparent p-0 text-xs font-medium shadow-none focus:ring-0">
                <SelectValue />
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

          <div className="flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-3.5 py-1.5">
            <DollarSign className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <div className="min-w-0 flex-1">
              <label htmlFor="search-max-price" className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Max Price
              </label>
              <Input
                id="search-max-price"
                type="number"
                min={0}
                placeholder="Any"
                value={filters.maxPrice}
                onChange={(e) => setFilters((prev) => ({ ...prev, maxPrice: e.target.value }))}
                className="h-5 border-0 bg-transparent p-0 font-mono text-xs focus-visible:ring-0"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="h-11 rounded-full px-5 ds-3d-copper-btn border-0 font-semibold text-sm shrink-0"
          >
            <Search className="h-4 w-4 mr-2" />
            Search Suites
          </Button>
        </div>
      </form>

      {/* Mobile Horizontal Type Pills + Vaul Filter Drawer */}
      <div className="flex md:hidden items-center gap-2">
        <div className="flex-1 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {SUITE_TYPE_OPTIONS.map((opt) => {
            const active = filters.roomType === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleTypePillClick(opt.value)}
                className={cn(
                  "shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors border",
                  active
                    ? "bg-foreground text-background border-foreground"
                    : "bg-card text-muted-foreground border-border hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        <Drawer open={filterDrawerOpen} onOpenChange={setFilterDrawerOpen}>
          <DrawerTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              aria-label="Open suite filters"
              className="shrink-0 h-9 w-9 rounded-full"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </Button>
          </DrawerTrigger>
          <DrawerContent className="px-4 pb-8 pt-2">
            <DrawerHeader className="px-0 text-left">
              <DrawerTitle className="font-display text-xl font-bold">Filter Suites</DrawerTitle>
              <DrawerDescription>Choose your dates, party size, and budget</DrawerDescription>
            </DrawerHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="m-checkin" className="text-xs text-muted-foreground">Check-in</Label>
                  <Input
                    id="m-checkin"
                    type="date"
                    value={filters.checkIn}
                    onChange={(e) => setFilters((prev) => ({ ...prev, checkIn: e.target.value }))}
                    className="rounded-xl font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="m-checkout" className="text-xs text-muted-foreground">Check-out</Label>
                  <Input
                    id="m-checkout"
                    type="date"
                    value={filters.checkOut}
                    min={filters.checkIn || undefined}
                    onChange={(e) => setFilters((prev) => ({ ...prev, checkOut: e.target.value }))}
                    className="rounded-xl font-mono text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="m-guests" className="text-xs text-muted-foreground">Guests</Label>
                  <Select
                    value={String(filters.guests)}
                    onValueChange={(val) => setFilters((prev) => ({ ...prev, guests: Number(val) }))}
                  >
                    <SelectTrigger id="m-guests" className="rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 Guest</SelectItem>
                      <SelectItem value="2">2 Guests</SelectItem>
                      <SelectItem value="3">3 Guests</SelectItem>
                      <SelectItem value="4">4 Guests</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="m-price" className="text-xs text-muted-foreground">Max Price / Night</Label>
                  <Input
                    id="m-price"
                    type="number"
                    min={0}
                    placeholder="Any"
                    value={filters.maxPrice}
                    onChange={(e) => setFilters((prev) => ({ ...prev, maxPrice: e.target.value }))}
                    className="rounded-xl font-mono"
                  />
                </div>
              </div>
              {attributeOptions.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Suite features</Label>
                  <div className="flex flex-wrap gap-2">
                    {attributeOptions.map((attr) => {
                      const active = filters.attributes.includes(attr.code)
                      return (
                        <button
                          key={attr.code}
                          type="button"
                          onClick={() =>
                            setFilters((prev) => ({
                              ...prev,
                              attributes: prev.attributes.includes(attr.code)
                                ? prev.attributes.filter((item) => item !== attr.code)
                                : [...prev.attributes, attr.code],
                            }))
                          }
                          aria-pressed={active}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                            active
                              ? "border-[var(--accent-copper)] bg-[var(--accent-copper)]/10 text-foreground"
                              : "border-border bg-card text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <RoomAttributeIcon iconKey={attr.iconKey} className="h-3.5 w-3.5" />
                          {attr.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <Button type="button" variant="outline" onClick={handleReset} className="flex-1 rounded-lg">
                  Reset
                </Button>
                <Button type="submit" className="flex-1 rounded-lg ds-3d-copper-btn border-0 font-semibold">
                  Apply filters
                </Button>
              </div>
            </form>
          </DrawerContent>
        </Drawer>
      </div>

      {/* Multi-Property Selector Pills (only shown when > 1 active hotel exists) */}
      {properties.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => handlePropertyPillClick("all")}
            className={cn(
              "shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              filters.propertyPublicId === "all"
                ? "bg-foreground text-background border-foreground"
                : "bg-card text-muted-foreground border-border hover:text-foreground",
            )}
          >
            <Building2 className="h-3.5 w-3.5" />
            All Properties
          </button>
          {properties.map((p) => {
            const active = filters.propertyPublicId === p.publicId
            return (
              <button
                key={p.publicId}
                type="button"
                onClick={() => handlePropertyPillClick(p.publicId)}
                className={cn(
                  "shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-[var(--accent-copper)]/60 bg-[var(--accent-copper)]/15 text-foreground"
                    : "bg-card text-muted-foreground border-border hover:text-foreground",
                )}
              >
                <span className="font-mono text-[10px] opacity-80">{p.code}</span>
                <span>{p.name}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* ABS Attribute Filter Chips (Desktop) */}
      {attributeOptions.length > 0 && (
        <div
          className="hidden md:flex flex-wrap items-center gap-2"
          aria-label="Filter by suite features"
        >
          {attributeOptions.map((attr) => {
            const active = filters.attributes.includes(attr.code)
            return (
              <button
                key={attr.code}
                type="button"
                onClick={() => handleToggleAttribute(attr.code)}
                aria-pressed={active}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-[var(--accent-copper)]/60 bg-[var(--accent-copper)]/15 text-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                <RoomAttributeIcon iconKey={attr.iconKey} className="h-3.5 w-3.5" />
                {attr.name}
              </button>
            )
          })}
        </div>
      )}

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">
          {loading
            ? "Loading suites..."
            : appliedDates
              ? `${rooms.length} ${rooms.length === 1 ? "suite" : "suites"} available for ${appliedDates.checkIn} – ${appliedDates.checkOut}`
              : `${rooms.length} ${rooms.length === 1 ? "suite" : "suites"} · Select dates for live availability`}
        </span>
        {(filters.propertyPublicId !== "all" || filters.building || filters.floor || filters.checkIn || filters.checkOut || filters.roomType !== "all" || filters.maxPrice || filters.guests > 1 || filters.attributes.length > 0) && (
          <button
            type="button"
            onClick={handleReset}
            className="font-medium text-[var(--accent-copper)] hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div className="ds-3d-card rounded-[22px] p-8 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-foreground">{error}</p>
          <Button variant="outline" size="sm" onClick={() => void fetchRooms(filters)} className="rounded-xl">
            <RefreshCw className="h-4 w-4 mr-2" />
            Retry
          </Button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading && !error && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="ds-3d-card h-48 rounded-[22px] animate-pulse bg-muted/60" />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && rooms.length === 0 && (
        <div className="ds-3d-card rounded-[22px] p-12 text-center space-y-3">
          <BedDouble className="h-10 w-10 mx-auto text-muted-foreground" />
          <h3 className="font-display text-xl font-semibold text-foreground">
            No matching suites found
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Try different dates, fewer guests, or clear your price filter to see all available rooms.
          </p>
          <Button variant="outline" size="sm" onClick={handleReset} className="rounded-xl">
            Show All Suites
          </Button>
        </div>
      )}

      {/* Variant L1 2×2 Editorial Suite Grid */}
      {!loading && !error && rooms.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {rooms.map((room) => {
            const detailParams = new URLSearchParams()
            if (appliedDates) {
              detailParams.set("checkIn", appliedDates.checkIn)
              detailParams.set("checkOut", appliedDates.checkOut)
            }
            if (filters.guests > 1) {
              detailParams.set("guests", String(filters.guests))
            }
            const detailQuery = detailParams.toString()
            const detailHref = detailQuery
              ? `/rooms/${room.publicId}?${detailQuery}`
              : `/rooms/${room.publicId}`
            return (
            <article
              key={room.publicId}
              className="ds-3d-card rounded-[22px] p-3.5 sm:p-4 flex flex-col sm:flex-row gap-4 transition-transform duration-200 hover:-translate-y-0.5"
            >
              <Link
                href={detailHref}
                className="relative block sm:w-56 shrink-0 overflow-hidden rounded-2xl bg-muted aspect-[16/10] sm:aspect-[4/3]"
              >
                <img
                  src={resolvePrimaryRoomImage(room)}
                  alt={suiteTitle(room)}
                  loading="lazy"
                  width={600}
                  height={450}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                />
                {getRenderableGalleryPhotos(room.photos).length > 1 && (
                  <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/60 backdrop-blur-sm px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-white">
                    <Camera className="h-3 w-3" />
                    {getRenderableGalleryPhotos(room.photos).length}
                  </span>
                )}
              </Link>

              <div className="flex flex-1 flex-col justify-between gap-4 min-w-0">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={detailHref}
                      className="font-display text-lg font-bold tracking-tight text-foreground hover:text-[var(--accent-copper)] transition-colors truncate"
                    >
                      {suiteTitle(room)}
                    </Link>
                    {appliedDates && (
                      <span className="shrink-0 inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                        Available for dates
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {room.capacity} {room.capacity === 1 ? "Guest" : "Guests"}
                    </span>
                    {room.areaSqm !== null && room.areaSqm !== undefined && (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Maximize2 className="h-3 w-3" />
                        {room.areaSqm} m²
                      </span>
                    )}
                    {room.bedConfiguration && (
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="h-3.5 w-3.5" />
                        {room.bedConfiguration}
                      </span>
                    )}
                  </div>
                  {(formatSuiteHierarchy(room) || (properties.length > 1 && room.propertyCode)) && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      {properties.length > 1 && room.propertyCode && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                          <Building2 className="h-2.5 w-2.5 text-[var(--accent-copper)]" />
                          {room.propertyCode}
                        </span>
                      )}
                      {formatSuiteHierarchy(room) && (
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3 w-3" />
                          {formatSuiteHierarchy(room)}
                        </span>
                      )}
                    </div>
                  )}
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
                        <span className="text-[11px]">+{room.attributes.length - 4} more</span>
                      )}
                    </div>
                  )}
                  {room.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {room.description}
                    </p>
                  )}
                  <p className="font-mono text-xl font-bold tabular-nums text-foreground pt-0.5">
                    {formatNightlyRate(room.price, room.currency)}
                    <span className="font-sans text-xs font-normal text-muted-foreground">
                      {" "}
                      / night
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <Button
                    size="sm"
                    onClick={() => setSelectedRoom(room)}
                    className="flex-1 rounded-xl ds-3d-copper-btn border-0 font-semibold"
                  >
                    Book Suite
                  </Button>
                  <Button asChild size="sm" variant="outline" className="flex-1 rounded-xl">
                    <Link href={detailHref}>View Suite</Link>
                  </Button>
                </div>
              </div>
            </article>
            )
          })}
        </div>
      )}

      {/* Virtual Suites (Combined Connecting Rooms) */}
      {!loading && !error && virtualSuites.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-border">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Combined Virtual Suites
            </h2>
            <p className="text-sm text-muted-foreground">
              Connecting rooms paired into larger residences. Request directly through Front Desk.
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {virtualSuites.map((suite) => (
              <div
                key={suite.publicId}
                className="ds-3d-card rounded-[22px] p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-foreground">
                      {suite.name}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {properties.length > 1 && suite.propertyCode ? `${suite.propertyCode} — ` : ""}
                      Combines {formatSuiteComponents(suite.components)}
                    </p>
                  </div>
                  {appliedDates && suite.available !== null && suite.available !== undefined && (
                    <span
                      className={cn(
                        "shrink-0 rounded-md px-2 py-0.5 text-xs font-medium",
                        suite.available
                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                          : "bg-rose-500/12 text-rose-700 dark:text-rose-300",
                      )}
                    >
                      {suite.available ? "Available" : "Unavailable"}
                    </span>
                  )}
                </div>
                {suite.description && (
                  <p className="text-sm text-muted-foreground line-clamp-2">{suite.description}</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Users className="h-3.5 w-3.5" />
                    Up to {suite.capacity} guests
                  </span>
                  <span className="font-bold tabular-nums text-foreground">
                    {formatNightlyRate(suite.price, suite.currency)}
                    <span className="text-xs font-normal text-muted-foreground"> / night</span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 pt-1 text-xs">
                  {suite.components.map((comp) => {
                    const compQs = new URLSearchParams()
                    if (appliedDates) {
                      compQs.set("checkIn", appliedDates.checkIn)
                      compQs.set("checkOut", appliedDates.checkOut)
                    }
                    const suffix = compQs.toString() ? `?${compQs.toString()}` : ""
                    return (
                      <Link
                        key={comp.roomPublicId}
                        href={`/rooms/${comp.roomPublicId}${suffix}`}
                        className="font-medium text-[var(--accent-copper)] hover:underline"
                      >
                        View Room {comp.number}
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {selectedRoom && (
        <SuiteBookingSheet
          open={Boolean(selectedRoom)}
          onOpenChange={(open) => {
            if (!open) setSelectedRoom(null)
          }}
          room={selectedRoom}
          initialCheckIn={filters.checkIn || undefined}
          initialCheckOut={filters.checkOut || undefined}
          initialGuests={filters.guests}
          onBookingSuccess={() => void fetchRooms(filters)}
        />
      )}
    </div>
  )
}
