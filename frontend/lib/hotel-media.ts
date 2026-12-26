/**
 * Local bespoke luxury hospitality photography generated for MyBooking Overlook
 * (P4-W3-T05 Variant L1 — zero external hotlinks, zero legacy coworking assets).
 */
export const HERO_OVERLOOK_IMAGE = "/images/hotel/hero-overlook.jpg"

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

export function getSuiteImage(roomType?: string | null): string {
  if (!roomType) return SUITE_IMAGES.DOUBLE
  return SUITE_IMAGES[roomType.toUpperCase()] ?? SUITE_IMAGES.DOUBLE
}

export function getEventImage(eventType?: string | null): string {
  if (!eventType) return EVENT_IMAGES.CONFERENCE
  return EVENT_IMAGES[eventType.toUpperCase()] ?? EVENT_IMAGES.CONFERENCE
}
