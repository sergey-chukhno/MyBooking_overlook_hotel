"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  CalendarDays,
  Clock,
  MapPin,
  Search,
  Sparkles,
  Users,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { GuestPortalShell, StatusBadge } from "@/components/ds"
import { SuiteBookingSheet } from "@/components/guest/suite-booking-sheet"
import {
  API_ENDPOINTS,
  apiClient,
  eventApi,
  type Event,
  type PaginatedResponse,
  type Room,
} from "@/lib/api"
import { HERO_OVERLOOK_IMAGE, getEventImage, getSuiteImage } from "@/lib/hotel-media"

function formatMoney(amount: number, currency?: string): string {
  const code = currency || "USD"
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    return `${amount} ${code}`
  }
}

function suiteTitle(room: Room): string {
  return room.roomType === "DELUXE" || room.roomType === "FAMILY"
    ? `Suite ${room.number} · ${room.roomType}`
    : `Room ${room.number} · ${room.roomType}`
}

function formatEventDate(value?: string): string {
  if (!value) return "Upcoming"
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export default function HomePage() {
  const router = useRouter()
  const [rooms, setRooms] = useState<Room[]>([])
  const [events, setEvents] = useState<Event[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null)

  const [checkIn, setCheckIn] = useState("")
  const [checkOut, setCheckOut] = useState("")
  const [guests, setGuests] = useState("2")
  const [roomType, setRoomType] = useState("all")

  useEffect(() => {
    let active = true
    Promise.allSettled([
      apiClient.get<PaginatedResponse<Room> | Room[]>(`${API_ENDPOINTS.ROOMS.LIST}?page=0&size=8`),
      eventApi.getAllEvents(0, 3),
    ])
      .then(([roomsRes, eventsRes]) => {
        if (!active) return
        let loadedAny = false
        if (roomsRes.status === "fulfilled") {
          const raw = roomsRes.value
          const list = Array.isArray(raw) ? raw : raw.content ?? []
          setRooms(list.filter((r) => r.status !== "OUT_OF_SERVICE").slice(0, 4))
          loadedAny = true
        }
        if (eventsRes.status === "fulfilled") {
          setEvents(eventsRes.value.content?.slice(0, 3) ?? [])
          loadedAny = true
        }
        if (!loadedAny) {
          setError("Unable to load live suites and experiences right now.")
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const params = new URLSearchParams()
    if (checkIn) params.set("checkIn", checkIn)
    if (checkOut) params.set("checkOut", checkOut)
    if (guests && guests !== "1") params.set("guests", guests)
    if (roomType !== "all") params.set("roomType", roomType)
    const qs = params.toString()
    router.push(qs ? `/rooms?${qs}` : "/rooms")
  }

  return (
    <GuestPortalShell>
      <div className="space-y-12">
        {/* Editorial Hero Header + Architectural Photography */}
        <section className="space-y-6">
          <div className="text-center max-w-3xl mx-auto pt-2 sm:pt-4 space-y-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-copper)]">
              Overlook Flagship · Alpine Hospitality
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-foreground text-balance">
              Refined Suites &amp; Alpine Stays
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto text-pretty">
              Direct reservations with live suite availability, transparent pricing, and curated property experiences.
            </p>
          </div>

          {/* Recessed Floating Quick-Search Pill */}
          <form
            onSubmit={handleQuickSearch}
            className="ds-3d-card mx-auto max-w-5xl rounded-3xl sm:rounded-full p-3 sm:p-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_0.75fr_0.9fr_auto] gap-2.5 items-center">
              <div className="flex items-center gap-2 rounded-2xl sm:rounded-full border border-border/70 bg-muted/40 px-3 py-1.5">
                <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <label htmlFor="home-checkin" className="block text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                    Check-in
                  </label>
                  <Input
                    id="home-checkin"
                    type="date"
                    value={checkIn}
                    onChange={(e) => setCheckIn(e.target.value)}
                    className="h-6 border-0 bg-transparent p-0 text-xs font-mono focus-visible:ring-0"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-2xl sm:rounded-full border border-border/70 bg-muted/40 px-3 py-1.5">
                <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <label htmlFor="home-checkout" className="block text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                    Check-out
                  </label>
                  <Input
                    id="home-checkout"
                    type="date"
                    value={checkOut}
                    min={checkIn || undefined}
                    onChange={(e) => setCheckOut(e.target.value)}
                    className="h-6 border-0 bg-transparent p-0 text-xs font-mono focus-visible:ring-0"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-2xl sm:rounded-full border border-border/70 bg-muted/40 px-3 py-1.5">
                <Users className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <label htmlFor="home-guests" className="block text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                    Guests
                  </label>
                  <Select value={guests} onValueChange={setGuests}>
                    <SelectTrigger id="home-guests" className="h-6 border-0 bg-transparent p-0 text-xs font-mono focus:ring-0 shadow-none">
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
              </div>

              <div className="rounded-2xl sm:rounded-full border border-border/70 bg-muted/40 px-3 py-1.5">
                <label htmlFor="home-type" className="block text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                  Suite Type
                </label>
                <Select value={roomType} onValueChange={setRoomType}>
                  <SelectTrigger id="home-type" className="h-6 border-0 bg-transparent p-0 text-xs font-medium focus:ring-0 shadow-none">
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

              <Button
                type="submit"
                className="h-11 rounded-2xl sm:rounded-full px-6 ds-3d-copper-btn border-0 font-semibold text-sm shrink-0"
              >
                <Search className="h-4 w-4 mr-2" />
                Search Suites
              </Button>
            </div>
          </form>

          {/* Hero LCP Photograph (explicit aspect ratio for CLS ≈ 0) */}
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[28px] border border-border/80 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.35)] aspect-[16/9] sm:aspect-[21/9] bg-muted">
            <img
              src={HERO_OVERLOOK_IMAGE}
              alt="MyBooking Overlook Flagship limestone terrace overlooking the sunlit alpine valley"
              fetchPriority="high"
              width={1200}
              height={675}
              className="h-full w-full object-cover"
            />
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive text-center">
            {error}
          </div>
        )}

        {/* Featured Suites Grid */}
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Featured Suites
              </h2>
              <p className="text-sm text-muted-foreground">
                Live inventory sourced directly from our property desk
              </p>
            </div>
            <Link
              href="/rooms"
              className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent-copper)] hover:underline shrink-0"
            >
              View all suites
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {[0, 1].map((i) => (
                <div key={i} className="ds-3d-card h-48 rounded-[22px] animate-pulse bg-muted/60" />
              ))}
            </div>
          ) : rooms.length === 0 ? (
            <div className="ds-3d-card rounded-[22px] p-10 text-center">
              <p className="font-display text-lg font-semibold text-foreground">
                No suites currently available
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Try adjusting your dates or browse the full suite directory.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {rooms.map((room) => (
                <article
                  key={room.publicId}
                  className="ds-3d-card rounded-[22px] p-3.5 sm:p-4 flex flex-col sm:flex-row gap-4 transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <Link
                    href={`/rooms/${room.publicId}`}
                    className="block sm:w-52 shrink-0 overflow-hidden rounded-2xl bg-muted aspect-[16/10] sm:aspect-[4/3]"
                  >
                    <img
                      src={getSuiteImage(room.roomType)}
                      alt={suiteTitle(room)}
                      loading="lazy"
                      width={600}
                      height={450}
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                    />
                  </Link>
                  <div className="flex flex-1 flex-col justify-between gap-3 min-w-0">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/rooms/${room.publicId}`}
                          className="font-display text-lg font-bold tracking-tight text-foreground hover:text-[var(--accent-copper)] transition-colors truncate"
                        >
                          {suiteTitle(room)}
                        </Link>
                        <StatusBadge status={room.status} />
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Users className="h-3.5 w-3.5" />
                        {room.capacity} {room.capacity === 1 ? "Guest" : "Guests"}
                      </p>
                      <p className="font-mono text-lg font-bold tabular-nums text-foreground">
                        {formatMoney(room.price, room.currency)}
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
                        <Link href={`/rooms/${room.publicId}`}>View Suite</Link>
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Curated Experiences Section */}
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Curated Experiences
              </h2>
              <p className="text-sm text-muted-foreground">
                Thermal spa rituals, alpine wellness, and private gatherings
              </p>
            </div>
            <Link
              href="/events"
              className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent-copper)] hover:underline shrink-0"
            >
              All experiences
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="ds-3d-card h-72 rounded-[22px] animate-pulse bg-muted/60" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="ds-3d-card rounded-[22px] p-10 text-center">
              <Sparkles className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
              <p className="font-display text-lg font-semibold text-foreground">
                No upcoming experiences scheduled
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Check back soon for new seasonal wellness and dining events.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {events.map((event) => (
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
                  </div>
                  <div className="p-4 flex flex-1 flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-foreground line-clamp-1">
                          {event.name || event.title}
                        </h3>
                        <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {event.eventType}
                        </span>
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" />
                        {formatEventDate(event.startAt)}
                      </p>
                      {event.installationName && (
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5" />
                          {event.installationName}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-border/70">
                      <span className="font-mono text-base font-bold tabular-nums text-foreground">
                        {formatMoney(event.price, event.currency)}
                      </span>
                      <Button asChild size="sm" variant="outline" className="rounded-xl">
                        <Link href="/events">Explore</Link>
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {selectedRoom && (
        <SuiteBookingSheet
          open={Boolean(selectedRoom)}
          onOpenChange={(open) => {
            if (!open) setSelectedRoom(null)
          }}
          room={selectedRoom}
          initialCheckIn={checkIn || undefined}
          initialCheckOut={checkOut || undefined}
          initialGuests={Number(guests) || 1}
        />
      )}
    </GuestPortalShell>
  )
}
