import type { ComponentType } from "react"
import {
  Accessibility,
  Bath,
  BedDouble,
  Check,
  Coffee,
  DoorOpen,
  Droplets,
  Flame,
  Mountain,
  Sofa,
  Sun,
} from "lucide-react"
import type { RoomAttributeCategory, RoomConnectionType } from "@/lib/api"

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  mountain: Mountain,
  sun: Sun,
  flame: Flame,
  "bed-double": BedDouble,
  sofa: Sofa,
  droplets: Droplets,
  accessibility: Accessibility,
  "door-open": DoorOpen,
  bath: Bath,
  coffee: Coffee,
}

export const ATTRIBUTE_ICON_OPTIONS = [
  { value: "mountain", label: "Mountain" },
  { value: "sun", label: "Balcony / Sun" },
  { value: "flame", label: "Fireplace" },
  { value: "bed-double", label: "Bed" },
  { value: "sofa", label: "Sofa bed" },
  { value: "droplets", label: "Rain shower" },
  { value: "accessibility", label: "Accessibility" },
  { value: "door-open", label: "Connecting door" },
  { value: "bath", label: "Soaking tub" },
  { value: "coffee", label: "Espresso / Desk" },
] as const

export function RoomAttributeIcon({
  iconKey,
  className = "h-3.5 w-3.5",
}: {
  iconKey?: string | null
  className?: string
}) {
  const Icon = (iconKey && ICON_MAP[iconKey]) || Check
  return <Icon className={className} aria-hidden="true" />
}

export const ATTRIBUTE_CATEGORY_LABELS: Record<RoomAttributeCategory, string> = {
  VIEW: "View",
  BEDDING: "Bedding",
  OUTDOOR: "Outdoor",
  ACCESSIBILITY: "Accessibility",
  WELLNESS: "Wellness",
  FAMILY: "Family",
  WORKSPACE: "Workspace",
}

export const CONNECTION_TYPE_LABELS: Record<RoomConnectionType, string> = {
  INTERIOR_DOOR: "Interior door",
  ADJACENT_BALCONY: "Adjacent balcony",
  SHARED_FOYER: "Shared foyer",
}
