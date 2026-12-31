"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Box, ChevronLeft, ChevronRight, Expand, X } from "lucide-react"
import { ROOM_PHOTO_TYPE_LABELS, type RoomPhoto } from "@/lib/api"
import { getRenderableGalleryPhotos, getSuiteImage, isSafeRoomMediaUrl } from "@/lib/hotel-media"
import { cn } from "@/lib/utils"

interface RoomPhotoGalleryProps {
  photos?: RoomPhoto[] | null
  roomType?: string | null
  suiteTitle: string
}

const SWIPE_THRESHOLD_PX = 40

/**
 * P4-W4-T04 (DS-001 Variant L1):
 * Multi-photo editorial gallery with thumbnails, photo-type badges, keyboard navigation,
 * 375px touch swipe, fullscreen lightbox, and fail-closed Safe-URL + onError fallback.
 * Never exposes internal operational status fields.
 */
export function RoomPhotoGallery({ photos, roomType, suiteTitle }: RoomPhotoGalleryProps) {
  const fallbackSrc = getSuiteImage(roomType)

  const items = useMemo(() => {
    const safeActive = getRenderableGalleryPhotos(photos)
    // Prefer primary photo first while preserving displayOrder for the rest
    const primaryIndex = safeActive.findIndex((p) => p.isPrimary)
    if (primaryIndex > 0) {
      const copy = [...safeActive]
      const [primary] = copy.splice(primaryIndex, 1)
      return [primary, ...copy]
    }
    return safeActive
  }, [photos])

  const hasModel3dHook = useMemo(
    () =>
      (photos ?? []).some(
        (photo) =>
          photo.isActive !== false &&
          (photo.photoType ?? "").trim().toUpperCase() === "MODEL_3D_GLB" &&
          isSafeRoomMediaUrl(photo.photoUrl, photo.photoType),
      ),
    [photos],
  )

  const [activeIndex, setActiveIndex] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({})
  const touchStartXRef = useRef<number | null>(null)

  // Clamp index declaratively to avoid React 19 setState-in-effect warnings
  const safeIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0
  const current = items[safeIndex] ?? null

  const resolveSrc = useCallback(
    (url: string) => (brokenUrls[url] ? fallbackSrc : url),
    [brokenUrls, fallbackSrc],
  )

  const markBroken = useCallback((url: string) => {
    setBrokenUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }))
  }, [])

  const goPrev = useCallback(() => {
    if (items.length <= 1) return
    setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1))
  }, [items.length])

  const goNext = useCallback(() => {
    if (items.length <= 1) return
    setActiveIndex((prev) => (prev >= items.length - 1 ? 0 : prev + 1))
  }, [items.length])

  useEffect(() => {
    if (!lightboxOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLightboxOpen(false)
      } else if (event.key === "ArrowLeft") {
        event.preventDefault()
        goPrev()
      } else if (event.key === "ArrowRight") {
        event.preventDefault()
        goNext()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [lightboxOpen, goNext, goPrev])

  const handleTouchStart = (event: React.TouchEvent) => {
    touchStartXRef.current = event.changedTouches[0]?.clientX ?? null
  }

  const handleTouchEnd = (event: React.TouchEvent) => {
    const startX = touchStartXRef.current
    touchStartXRef.current = null
    if (startX === null || items.length <= 1) return
    const endX = event.changedTouches[0]?.clientX
    if (typeof endX !== "number") return
    const deltaX = endX - startX
    if (Math.abs(deltaX) >= SWIPE_THRESHOLD_PX) {
      if (deltaX < 0) goNext()
      else goPrev()
    }
  }

  // Zero-photo clean fallback to the bespoke suite image (no empty carousel chrome)
  if (!current) {
    return (
      <div className="relative overflow-hidden rounded-[24px] border border-border/80 bg-muted aspect-[16/10] shadow-[0_20px_50px_-24px_rgba(15,23,42,0.28)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={fallbackSrc}
          alt={suiteTitle}
          fetchPriority="high"
          width={1200}
          height={750}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        {hasModel3dHook && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/90 backdrop-blur-sm px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-foreground">
            <Box className="h-3 w-3 text-[var(--accent-copper)]" />
            3D Tour Hook Ready
          </span>
        )}
      </div>
    )
  }

  const typeKey = (current.photoType ?? "STANDARD").toUpperCase()
  const typeLabel = ROOM_PHOTO_TYPE_LABELS[typeKey] ?? typeKey
  const altText = current.caption?.trim() || `${suiteTitle} — ${typeLabel}`

  return (
    <div className="space-y-3">
      {/* Main Hero Frame */}
      <div
        className="group relative overflow-hidden rounded-[24px] border border-border/80 bg-muted aspect-[16/10] shadow-[0_20px_50px_-24px_rgba(15,23,42,0.28)]"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          aria-label={`Open ${suiteTitle} photo gallery fullscreen`}
          className="block h-full w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-copper)] focus-visible:ring-offset-2"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolveSrc(current.photoUrl)}
            alt={altText}
            fetchPriority="high"
            width={1200}
            height={750}
            referrerPolicy="no-referrer"
            onError={() => markBroken(current.photoUrl)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </button>

        {/* Top Badges */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-white/20 bg-black/55 backdrop-blur-md px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
            {typeLabel}
          </span>
          {hasModel3dHook && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-copper)]/40 bg-black/60 backdrop-blur-md px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
              <Box className="h-3 w-3 text-[var(--accent-copper)]" />
              3D Ready
            </span>
          )}
        </div>

        <div className="absolute top-3.5 right-3.5 flex items-center gap-2">
          {items.length > 1 && (
            <span className="pointer-events-none inline-flex items-center rounded-full border border-white/20 bg-black/55 backdrop-blur-md px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-white">
              {safeIndex + 1} / {items.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label="Expand photo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75"
          >
            <Expand className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Prev / Next Controls */}
        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md transition-all hover:bg-black/80"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md transition-all hover:bg-black/80"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Caption Bar */}
      {current.caption && (
        <p className="px-1 text-xs leading-relaxed text-muted-foreground">
          {current.caption}
        </p>
      )}

      {/* Thumbnail Strip */}
      {items.length > 1 && (
        <div
          className="flex items-center gap-2.5 overflow-x-auto pb-1"
          role="list"
          aria-label="Suite gallery thumbnails"
        >
          {items.map((photo, idx) => {
            const isSelected = idx === safeIndex
            const label =
              photo.caption?.trim() ||
              `${suiteTitle} photo ${idx + 1}`
            return (
              <button
                key={photo.publicId}
                type="button"
                role="listitem"
                aria-current={isSelected ? "true" : undefined}
                aria-label={`View ${label}`}
                onClick={() => setActiveIndex(idx)}
                className={cn(
                  "relative shrink-0 overflow-hidden rounded-xl border-2 aspect-[4/3] w-24 sm:w-28 bg-muted transition-all",
                  isSelected
                    ? "border-[var(--accent-copper)] ring-2 ring-[var(--accent-copper)]/25 opacity-100"
                    : "border-transparent opacity-70 hover:opacity-100",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveSrc(photo.photoUrl)}
                  alt={label}
                  loading="lazy"
                  width={220}
                  height={165}
                  referrerPolicy="no-referrer"
                  onError={() => markBroken(photo.photoUrl)}
                  className="h-full w-full object-cover"
                />
              </button>
            )
          })}
        </div>
      )}

      {/* Fullscreen DS-001 Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${suiteTitle} fullscreen gallery`}
          className="fixed inset-0 z-50 flex flex-col justify-between bg-black/92 p-4 sm:p-6 backdrop-blur-md"
          onClick={() => setLightboxOpen(false)}
        >
          {/* Top Bar */}
          <div
            className="flex items-center justify-between gap-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-copper)]">
                {typeLabel}
                {items.length > 1 ? ` · ${safeIndex + 1} / ${items.length}` : ""}
              </p>
              <p className="font-display text-base sm:text-lg font-bold truncate">
                {suiteTitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close lightbox"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Center Image */}
          <div
            className="relative flex flex-1 items-center justify-center my-4 min-h-0"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {items.length > 1 && (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous photo"
                className="absolute left-0 sm:left-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolveSrc(current.photoUrl)}
              alt={altText}
              referrerPolicy="no-referrer"
              onError={() => markBroken(current.photoUrl)}
              className="max-h-[75vh] max-w-full rounded-2xl object-contain shadow-2xl"
            />

            {items.length > 1 && (
              <button
                type="button"
                onClick={goNext}
                aria-label="Next photo"
                className="absolute right-0 sm:right-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Caption & Keyboard Hint */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/80"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="max-w-2xl leading-relaxed">{current.caption || suiteTitle}</p>
            {items.length > 1 && (
              <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-wider text-white/55">
                ← / → Navigate · Esc Close
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
