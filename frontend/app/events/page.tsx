"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import {
  Clock,
  MapPin,
  PartyPopper,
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
import { GuestPortalShell } from "@/components/ds"
import { EventBookingModal } from "@/components/event-booking-modal"
import { useAuth } from "@/components/auth-provider"
import {
  eventApi,
  installationApi,
  type Event,
  type EventSearchCriteria,
  type Installation,
} from "@/lib/api"
import { getEventImage } from "@/lib/hotel-media"
import { cn } from "@/lib/utils"
import { toast } from "sonner"

const EVENT_TYPES = [
  { value: "all", label: "All" },
  { value: "SPA", label: "Spa" },
  { value: "YOGA_CLASS", label: "Yoga" },
  { value: "FITNESS", label: "Fitness" },
  { value: "CONFERENCE", label: "Conference" },
  { value: "WEDDING", label: "Wedding" },
] as const

const EVENT_BADGE_STYLES: Record<string, string> = {
  SPA: "bg-rose-500/12 text-rose-700 border-rose-500/25 dark:text-rose-300",
  CONFERENCE: "bg-sky-500/12 text-sky-700 border-sky-500/25 dark:text-sky-300",
  YOGA_CLASS: "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-300",
  FITNESS: "bg-amber-500/12 text-amber-700 border-amber-500/25 dark:text-amber-300",
  WEDDING: "bg-violet-500/12 text-violet-700 border-violet-500/25 dark:text-violet-300",
}

function formatDateTime(dateTime?: string): string {
  if (!dateTime) return "Upcoming"
  return new Date(dateTime).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatMoney(price: number, currency?: string): string {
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

export default function EventsPage() {
  const router = useRouter()
  const { isAuthenticated } = useAuth()

  const [events, setEvents] = useState<Event[]>([])
  const [installations, setInstallations] = useState<Installation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false)

  const [searchTerm, setSearchTerm] = useState("")
  const [eventTypeFilter, setEventTypeFilter] = useState("all")
  const [installationFilter, setInstallationFilter] = useState("all")
  const [priceRange, setPriceRange] = useState("all")
  const [searchCriteria, setSearchCriteria] = useState<EventSearchCriteria>({
    page: 0,
    size: 20,
  })

  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null)
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false)

  const loadEvents = useCallback(async (criteria: EventSearchCriteria) => {
    setLoading(true)
    setError(null)
    try {
      const response = await eventApi.searchEvents(criteria)
      setEvents(response.content ?? [])
    } catch (err) {
      console.error("Failed to load events:", err)
      setError("Unable to load hotel experiences right now.")
      setEvents([])
    } finally {
      setLoading(false)
    }
  }, [])

  // Single effect for initial load and filter changes (eliminates double-fetch on mount)
  useEffect(() => {
    void loadEvents(searchCriteria)
  }, [searchCriteria, loadEvents])

  useEffect(() => {
    let active = true
    installationApi
      .getAllInstallations()
      .then((list) => {
        if (active) setInstallations(list ?? [])
      })
      .catch(() => {
        if (active) setInstallations([])
      })
    return () => {
      active = false
    }
  }, [])

  const applyFilters = (overrideType?: string) => {
    const activeType = overrideType ?? eventTypeFilter
    setFilterDrawerOpen(false)
    setSearchCriteria({
      name: searchTerm.trim() || undefined,
      eventType:
        activeType !== "all"
          ? (activeType as EventSearchCriteria["eventType"])
          : undefined,
      installationPublicId:
        installationFilter !== "all" ? installationFilter : undefined,
      minPrice:
        priceRange === "low"
          ? 0
          : priceRange === "medium"
            ? 50
            : priceRange === "high"
              ? 100
              : undefined,
      maxPrice:
        priceRange === "low" ? 50 : priceRange === "medium" ? 100 : undefined,
      page: 0,
      size: 20,
    })
  }

  const handleClearFilters = () => {
    setSearchTerm("")
    setEventTypeFilter("all")
    setInstallationFilter("all")
    setPriceRange("all")
    setFilterDrawerOpen(false)
    setSearchCriteria({ page: 0, size: 20 })
  }

  const handleBookEvent = (event: Event) => {
    if (!isAuthenticated) {
      toast.info("Sign in with your guest account to book an experience.")
      router.push("/login?returnTo=/events")
      return
    }
    setSelectedEvent(event)
    setIsBookingModalOpen(true)
  }

  return (
    <GuestPortalShell>
      <div className="space-y-6 sm:space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2 pt-1">
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-foreground">
            Curated Experiences
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Thermal spa evenings, alpine yoga, fitness sessions, and private gatherings
          </p>
        </div>

        {/* Desktop Floating Filter Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            applyFilters()
          }}
          className="hidden md:block ds-3d-card rounded-full p-2.5"
        >
          <div className="grid grid-cols-[1.3fr_0.85fr_1fr_0.8fr_auto] gap-2 items-center">
            <div className="flex items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-4 py-2">
              <Search className="h-4 w-4 text-muted-foreground shrink-0" />
              <Input
                placeholder="Search experiences..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-6 border-0 bg-transparent p-0 text-sm focus-visible:ring-0"
              />
            </div>

            <Select value={eventTypeFilter} onValueChange={setEventTypeFilter}>
              <SelectTrigger className="rounded-full border-border/70 bg-muted/40 h-10">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                <SelectItem value="SPA">Spa</SelectItem>
                <SelectItem value="YOGA_CLASS">Yoga Class</SelectItem>
                <SelectItem value="FITNESS">Fitness</SelectItem>
                <SelectItem value="CONFERENCE">Conference</SelectItem>
                <SelectItem value="WEDDING">Wedding</SelectItem>
              </SelectContent>
            </Select>

            <Select value={installationFilter} onValueChange={setInstallationFilter}>
              <SelectTrigger className="rounded-full border-border/70 bg-muted/40 h-10">
                <SelectValue placeholder="Venue" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Venues</SelectItem>
                {installations.map((inst) => (
                  <SelectItem key={inst.publicId} value={inst.publicId}>
                    {inst.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={priceRange} onValueChange={setPriceRange}>
              <SelectTrigger className="rounded-full border-border/70 bg-muted/40 h-10">
                <SelectValue placeholder="Price" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any Price</SelectItem>
                <SelectItem value="low">$0 – $50</SelectItem>
                <SelectItem value="medium">$50 – $100</SelectItem>
                <SelectItem value="high">$100+</SelectItem>
              </SelectContent>
            </Select>

            <Button
              type="submit"
              className="h-10 rounded-full px-6 ds-3d-copper-btn border-0 font-semibold text-sm"
            >
              Filter
            </Button>
          </div>
        </form>

        {/* Mobile Category Pills + Vaul Filter Sheet */}
        <div className="flex md:hidden items-center gap-2">
          <div className="flex-1 flex items-center gap-2 overflow-x-auto pb-1">
            {EVENT_TYPES.map((opt) => {
              const active = eventTypeFilter === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setEventTypeFilter(opt.value)
                    applyFilters(opt.value)
                  }}
                  className={cn(
                    "shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold border transition-colors",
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
              <Button variant="outline" size="icon" aria-label="Filter experiences" className="shrink-0 h-9 w-9 rounded-full">
                <SlidersHorizontal className="h-4 w-4" />
              </Button>
            </DrawerTrigger>
            <DrawerContent className="px-4 pb-8 pt-2">
              <DrawerHeader className="px-0 text-left">
                <DrawerTitle className="font-display text-xl font-bold">Filter Experiences</DrawerTitle>
                <DrawerDescription>Narrow by keyword, venue, or price range</DrawerDescription>
              </DrawerHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="m-event-search" className="text-xs text-muted-foreground">Search</Label>
                  <Input
                    id="m-event-search"
                    placeholder="Spa, yoga, conference..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Venue</Label>
                  <Select value={installationFilter} onValueChange={setInstallationFilter}>
                    <SelectTrigger className="rounded-xl">
                      <SelectValue placeholder="All Venues" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Venues</SelectItem>
                      {installations.map((inst) => (
                        <SelectItem key={inst.publicId} value={inst.publicId}>
                          {inst.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Price Range</Label>
                  <Select value={priceRange} onValueChange={setPriceRange}>
                    <SelectTrigger className="rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any Price</SelectItem>
                      <SelectItem value="low">$0 – $50</SelectItem>
                      <SelectItem value="medium">$50 – $100</SelectItem>
                      <SelectItem value="high">$100+</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex gap-2.5 pt-2">
                  <Button variant="outline" onClick={handleClearFilters} className="flex-1 rounded-xl">
                    Reset
                  </Button>
                  <Button onClick={() => applyFilters()} className="flex-1 rounded-xl ds-3d-copper-btn border-0 font-semibold">
                    Apply
                  </Button>
                </div>
              </div>
            </DrawerContent>
          </Drawer>
        </div>

        {/* Results Count */}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-mono tabular-nums">
            {loading ? "Loading experiences..." : `${events.length} ${events.length === 1 ? "experience" : "experiences"}`}
          </span>
          {(searchTerm || eventTypeFilter !== "all" || installationFilter !== "all" || priceRange !== "all") && (
            <button type="button" onClick={handleClearFilters} className="font-medium text-[var(--accent-copper)] hover:underline">
              Clear filters
            </button>
          )}
        </div>

        {error && (
          <div className="ds-3d-card rounded-[22px] p-10 text-center space-y-3">
            <p className="font-display text-lg font-semibold text-foreground">{error}</p>
            <Button variant="outline" size="sm" onClick={() => void loadEvents(searchCriteria)} className="rounded-xl">
              <RefreshCw className="h-4 w-4 mr-2" />
              Retry
            </Button>
          </div>
        )}

        {loading && !error && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="ds-3d-card h-80 rounded-[22px] animate-pulse bg-muted/60" />
            ))}
          </div>
        )}

        {!loading && !error && events.length === 0 && (
          <div className="ds-3d-card rounded-[22px] p-12 text-center space-y-3">
            <PartyPopper className="h-10 w-10 mx-auto text-muted-foreground" />
            <h3 className="font-display text-xl font-semibold text-foreground">
              No experiences match your filters
            </h3>
            <p className="text-sm text-muted-foreground">
              Reset filters to browse all upcoming hotel events and wellness sessions.
            </p>
            <Button variant="outline" size="sm" onClick={handleClearFilters} className="rounded-xl">
              Clear Filters
            </Button>
          </div>
        )}

        {!loading && !error && events.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {events.map((event) => {
              const badgeClass =
                EVENT_BADGE_STYLES[event.eventType] ??
                "bg-muted text-muted-foreground border-border"
              return (
                <article
                  key={event.publicId}
                  className="ds-3d-card rounded-[22px] overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
                    <img
                      src={getEventImage(event.eventType)}
                      alt={event.name || event.eventType}
                      loading="lazy"
                      width={600}
                      height={375}
                      className="h-full w-full object-cover"
                    />
                    <span
                      className={cn(
                        "absolute top-3 right-3 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider backdrop-blur-md",
                        badgeClass,
                      )}
                    >
                      {event.eventType}
                    </span>
                  </div>

                  <div className="p-5 flex flex-1 flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <h2 className="font-display text-lg font-bold text-foreground">
                        {event.name || event.title}
                      </h2>
                      {event.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {event.description}
                        </p>
                      )}
                      <div className="space-y-1.5 pt-1 text-xs text-muted-foreground">
                        <p className="flex items-center gap-2">
                          <Clock className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                          <span>{formatDateTime(event.startAt)}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Users className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                          <span>{event.capacity ?? event.maxCapacity ?? 0} capacity</span>
                        </p>
                        {event.installationName && (
                          <p className="flex items-center gap-2">
                            <MapPin className="h-3.5 w-3.5 text-[var(--accent-copper)]" />
                            <span>{event.installationName}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-border/70">
                      <p className="font-mono text-lg font-bold tabular-nums text-foreground">
                        {formatMoney(event.price, event.currency)}
                      </p>
                      <Button
                        size="sm"
                        onClick={() => handleBookEvent(event)}
                        className="rounded-xl px-5 ds-3d-copper-btn border-0 font-semibold"
                      >
                        Book Event
                      </Button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {selectedEvent && (
        <EventBookingModal
          isOpen={isBookingModalOpen}
          onClose={() => {
            setIsBookingModalOpen(false)
            setSelectedEvent(null)
          }}
          event={selectedEvent as never}
          onBookingSuccess={() => void loadEvents(searchCriteria)}
        />
      )}
    </GuestPortalShell>
  )
}
