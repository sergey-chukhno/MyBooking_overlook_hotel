"use client"

import { Building2 } from "lucide-react"
import { useAuth } from "@/components/auth-provider"
import { canSwitchProperties } from "@/lib/rbac"

interface PropertySwitcherProps {
  className?: string
}

export function PropertySwitcher({ className = "" }: PropertySwitcherProps) {
  const { user, properties, activePropertyPublicId, setActivePropertyPublicId } = useAuth()

  if (!user || !canSwitchProperties(user.role) || properties.length === 0) {
    return null
  }

  if (properties.length === 1) {
    const assigned = properties[0]
    const label = `${assigned.code} · ${assigned.name}`
    return (
      <div
        className={`flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-sm ${className}`}
        data-testid="property-switcher"
        aria-label={`Assigned hotel property: ${label}`}
        title={label}
      >
        <Building2 className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
        <span className="text-sm font-medium text-foreground max-w-[200px] truncate">
          {label}
        </span>
      </div>
    )
  }

  const currentValue = activePropertyPublicId ?? properties[0]?.publicId ?? ""

  return (
    <div
      className={`flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-sm ${className}`}
      data-testid="property-switcher"
    >
      <Building2 className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
      <label htmlFor="active-property-select" className="sr-only">
        Active hotel property
      </label>
      <select
        id="active-property-select"
        aria-label="Active hotel property"
        value={currentValue}
        disabled={properties.length <= 1}
        onChange={(e) => setActivePropertyPublicId(e.target.value || null)}
        className="bg-transparent text-sm font-medium text-foreground focus:outline-none disabled:cursor-default disabled:opacity-90 max-w-[200px] truncate"
      >
        {properties.map((property) => (
          <option key={property.publicId} value={property.publicId}>
            {property.code} · {property.name}
          </option>
        ))}
      </select>
    </div>
  )
}
