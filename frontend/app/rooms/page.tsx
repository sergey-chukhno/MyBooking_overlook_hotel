"use client"

import { Suspense } from "react"
import { GuestPortalShell } from "@/components/ds"
import { RoomSearch } from "@/components/room-search"

export default function RoomsPage() {
  return (
    <GuestPortalShell>
      <div className="space-y-6 sm:space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2 pt-1">
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-foreground">
            Refined Suites &amp; Alpine Stays
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Direct reservations with live suite availability
          </p>
        </div>

        <Suspense
          fallback={
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="ds-3d-card h-48 rounded-[22px] animate-pulse bg-muted/60" />
              ))}
            </div>
          }
        >
          <RoomSearch />
        </Suspense>
      </div>
    </GuestPortalShell>
  )
}
