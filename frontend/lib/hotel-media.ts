/**
 * Local bespoke luxury hospitality photography generated for MyBooking Overlook
 * (P4-W3-T05 Variant L1 — zero external hotlinks, zero legacy coworking assets).
 * P4-W4-T04: Fail-closed Safe-URL validation mirroring backend MediaUrlValidator.
 */
export const HERO_OVERLOOK_IMAGE = "/images/hotel/hero-overlook.jpg"

export interface CuratedHotelAsset {
  readonly url: string
  readonly label: string
  readonly defaultType: "STANDARD" | "VIEW" | "AMENITY" | "EXTERIOR"
}

export const CURATED_HOTEL_GALLERY_ASSETS: readonly CuratedHotelAsset[] = Object.freeze([
  { url: "/images/hotel/suite-deluxe.jpg", label: "Deluxe Suite", defaultType: "STANDARD" },
  { url: "/images/hotel/suite-family.jpg", label: "Family Suite", defaultType: "STANDARD" },
  { url: "/images/hotel/suite-double.jpg", label: "Double Room", defaultType: "STANDARD" },
  { url: "/images/hotel/suite-single.jpg", label: "Single Suite", defaultType: "STANDARD" },
  { url: "/images/hotel/hero-overlook.jpg", label: "Alpine Vista", defaultType: "VIEW" },
  { url: "/images/hotel/event-spa.jpg", label: "Thermal Spa", defaultType: "AMENITY" },
  { url: "/images/hotel/event-experiences.jpg", label: "Lounge Terrace", defaultType: "EXTERIOR" },
])

const SUITE_IMAGES: Record<string, string> = {
  SINGLE: "/images/hotel/suite-single.jpg",
  DOUBLE: "/images/hotel/suite-double.jpg",
  DELUXE: "/images/hotel/suite-deluxe.jpg",
  FAMILY: "/images/hotel/suite-family.jpg",
}

const EVENT_IMAGES: Record<string, string> = {
  SPA: "/images/hotel/event-spa.jpg",
  YOGA_CLASS: "/images/hotel/event-experiences.jpg",
  FITNESS: "/images/hotel/event-spa.jpg",
  CONFERENCE: "/images/hotel/event-experiences.jpg",
  WEDDING: "/images/hotel/event-experiences.jpg",
}

const MAX_MEDIA_URL_LENGTH = 500
const MAX_HOST_LENGTH = 253
const LOCAL_PREFIX = "/images/hotel/"
const LOCAL_SAFE_PATH = /^\/images\/hotel\/[A-Za-z0-9._/-]+$/
const EXTERNAL_SAFE_PATH = /^\/[A-Za-z0-9._/-]+$/
const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/
const VALID_PUBLIC_FQDN =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]{0,57}[a-z0-9])?)$/
const IMAGE_EXTENSION = /^.*\/[A-Za-z0-9][A-Za-z0-9._-]*\.(jpg|jpeg|png|webp|avif)$/i
const MODEL_3D_EXTENSION = /^.*\/[A-Za-z0-9][A-Za-z0-9._-]*\.(jpg|jpeg|png|webp|avif|glb)$/i

const INTERNAL_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".arpa",
  ".home.arpa",
  ".localdomain",
  ".lan",
  ".corp",
]

function hasDotSegments(path: string): boolean {
  return path.split("/").some((segment) => segment === "." || segment === "..")
}

function hasValidExtension(path: string, photoType?: string | null): boolean {
  const isModel = (photoType ?? "").trim().toUpperCase() === "MODEL_3D_GLB"
  return (isModel ? MODEL_3D_EXTENSION : IMAGE_EXTENSION).test(path)
}

function isSafeLocalPath(path: string, photoType?: string | null): boolean {
  if (path.startsWith("//")) return false
  if (path.includes("?") || path.includes("#") || path.includes(";") || path.includes("%")) {
    return false
  }
  if (!path.startsWith(LOCAL_PREFIX) || path.length <= LOCAL_PREFIX.length) return false
  if (path.includes("//") || !LOCAL_SAFE_PATH.test(path)) return false
  if (hasDotSegments(path)) return false
  return hasValidExtension(path, photoType)
}

function isSafePublicFqdn(host: string): boolean {
  const lower = host.toLowerCase()
  if (!lower || lower.length > MAX_HOST_LENGTH) return false
  if (lower.includes("*") || lower.startsWith(".") || lower.endsWith(".")) return false
  if (lower === "localhost" || INTERNAL_HOST_SUFFIXES.some((s) => lower.endsWith(s))) {
    return false
  }
  if (lower.startsWith("[") || lower.endsWith("]") || lower.includes(":")) return false
  if (IPV4_LITERAL.test(lower)) return false
  return VALID_PUBLIC_FQDN.test(lower)
}

/**
 * Fail-closed client mirror of backend `MediaUrlValidator`.
 * Blocks XSS (`javascript:`, `data:`, `.svg`, `.html`), traversal (`..`, `%2e`, `%25`, `..;`),
 * cleartext `http://`, protocol-relative `//`, query/fragment smuggling, dotfiles, and SSRF IP/internal hosts.
 */
export function isSafeRoomMediaUrl(
  rawUrl?: string | null,
  photoType?: string | null,
): boolean {
  if (!rawUrl) return false
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed.length > MAX_MEDIA_URL_LENGTH) return false
  if (/[\x00-\x1f\x7f\s\\]/.test(trimmed)) return false
  if (trimmed.includes("%")) return false

  if (trimmed.startsWith("/")) {
    return isSafeLocalPath(trimmed, photoType)
  }

  // Require explicit https:// scheme with no query, fragment, userinfo, or malformed authority
  if (!/^https:\/\//i.test(trimmed)) return false
  if (trimmed.includes("?") || trimmed.includes("#") || trimmed.includes("@")) return false

  const afterScheme = trimmed.slice("https://".length)
  const slashIdx = afterScheme.indexOf("/")
  if (slashIdx <= 0) return false

  const rawAuthority = afterScheme.slice(0, slashIdx)
  const rawPath = afterScheme.slice(slashIdx)

  // Reject empty port ("host:"), non-443 ports, or IPv6 brackets
  let host = rawAuthority
  if (rawAuthority.includes(":")) {
    if (!rawAuthority.endsWith(":443") || rawAuthority.indexOf(":") !== rawAuthority.length - 4) {
      return false
    }
    host = rawAuthority.slice(0, -4)
  }

  if (!isSafePublicFqdn(host)) return false
  if (!rawPath || rawPath === "/" || rawPath.includes("//") || !EXTERNAL_SAFE_PATH.test(rawPath)) {
    return false
  }
  if (hasDotSegments(rawPath)) return false

  // Double-check against WHATWG URL parser to prevent parser differentials
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:" || parsed.search || parsed.hash || parsed.username || parsed.password) {
      return false
    }
    if (parsed.port !== "" && parsed.port !== "443") return false
    if (parsed.hostname.toLowerCase() !== host.toLowerCase()) return false
  } catch {
    return false
  }

  return hasValidExtension(rawPath, photoType)
}

/**
 * Returns `true` strictly for normalized local `/images/hotel/**` paths that pass
 * `isSafeRoomMediaUrl`. Never returns `true` for external `https://` URLs — used to
 * prevent pre-submit browser requests to unverified third-party origins during preview.
 */
export function isLocalHotelMediaPath(
  rawUrl?: string | null,
  photoType?: string | null,
): boolean {
  if (!rawUrl) return false
  const trimmed = rawUrl.trim()
  return trimmed.startsWith(LOCAL_PREFIX) && isSafeRoomMediaUrl(trimmed, photoType)
}

/**
 * Resolves a user-entered URL strictly against the frozen static curated local
 * hotel asset catalog so live `<img>` previews never pass tainted DOM text into `src`.
 */
export function resolveCuratedHotelPreviewAsset(
  rawUrl?: string | null,
): CuratedHotelAsset | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.trim()
  return CURATED_HOTEL_GALLERY_ASSETS.find((asset) => asset.url === trimmed) ?? null
}

export interface GalleryPhotoLike {
  photoUrl: string
  photoType?: string | null
  isPrimary?: boolean | null
  isActive?: boolean | null
  displayOrder?: number | null
}

/**
 * Returns active, Safe-URL-validated image assets ordered by `displayOrder` for `<img>` carousels.
 * Excludes `MODEL_3D_GLB` hooks so 3D models are never passed to an `<img>` element.
 */
export function getRenderableGalleryPhotos<T extends GalleryPhotoLike>(
  photos?: T[] | null,
): T[] {
  if (!photos || photos.length === 0) return []
  return photos
    .filter((photo) => {
      if (photo.isActive === false) return false
      if ((photo.photoType ?? "").trim().toUpperCase() === "MODEL_3D_GLB") return false
      return isSafeRoomMediaUrl(photo.photoUrl, photo.photoType)
    })
    .slice()
    .sort((a, b) => (a.displayOrder ?? Number.MAX_SAFE_INTEGER) - (b.displayOrder ?? Number.MAX_SAFE_INTEGER))
}

export function resolvePrimaryRoomImage(
  room?: { roomType?: string | null; photos?: GalleryPhotoLike[] | null } | null,
): string {
  const renderable = getRenderableGalleryPhotos(room?.photos)
  if (renderable.length > 0) {
    const primary = renderable.find((photo) => photo.isPrimary === true)
    return (primary ?? renderable[0]).photoUrl
  }
  return getSuiteImage(room?.roomType)
}

export function getSuiteImage(roomType?: string | null): string {
  if (!roomType) return SUITE_IMAGES.DOUBLE
  return SUITE_IMAGES[roomType.toUpperCase()] ?? SUITE_IMAGES.DOUBLE
}

export function getEventImage(eventType?: string | null): string {
  if (!eventType) return EVENT_IMAGES.CONFERENCE
  return EVENT_IMAGES[eventType.toUpperCase()] ?? EVENT_IMAGES.CONFERENCE
}
