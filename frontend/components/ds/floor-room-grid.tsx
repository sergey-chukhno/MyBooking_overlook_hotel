"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"

export type RoomKeycapStatus = "INS" | "OC" | "VD" | "OOO"

export interface FloorRoomTile {
  roomNumber: string
  floor: string
  status: RoomKeycapStatus
  suiteType?: string
  note?: string
}

export interface FloorRoomGridProps {
  title?: string
  rooms: FloorRoomTile[]
  onSelectRoom?: (room: FloorRoomTile) => void
  className?: string
}

const STATUS_STYLE: Record<
  RoomKeycapStatus,
  {
    label: string
    dot: string
    tile: string
  }
> = {
  INS: {
    label: "Inspected",
    dot: "bg-emerald-500 dark:bg-emerald-400",
    tile: "border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-200",
  },
  OC: {
    label: "Occupied",
    dot: "bg-slate-400 dark:bg-slate-400",
    tile: "border-slate-400/30 bg-slate-200/70 text-slate-800 dark:border-slate-500/30 dark:bg-slate-800/75 dark:text-slate-200",
  },
  VD: {
    label: "Vacant Dirty",
    dot: "bg-[#E08E45]",
    tile: "border-[#E08E45]/45 bg-[#E08E45]/12 text-[#8C4A12] dark:border-[#E08E45]/45 dark:bg-[#E08E45]/16 dark:text-[#F4B478]",
  },
  OOO: {
    label: "Out of Order",
    dot: "bg-rose-500 dark:bg-rose-400",
    tile: "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:border-rose-400/40 dark:bg-rose-500/16 dark:text-rose-200",
  },
}

const STATUS_ORDER: RoomKeycapStatus[] = ["INS", "OC", "VD", "OOO"]

export function FloorRoomGrid({
  title = "Floor-by-Floor Room Status",
  rooms,
  onSelectRoom,
  className,
}: FloorRoomGridProps) {
  const [activeFilter, setActiveFilter] = useState<RoomKeycapStatus | "ALL">("ALL")

  // Group rooms by floor preserving order
  const floors = Array.from(new Set(rooms.map((r) => r.floor)))

  return (
    <div className={cn("ds-3d-card flex flex-col justify-between rounded-[20px] p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
        <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.09em] text-foreground">
          {title}
        </h3>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter room status">
          {STATUS_ORDER.map((status) => {
            const meta = STATUS_STYLE[status]
            const isActive = activeFilter === status
            return (
              <button
                key={status}
                type="button"
                onClick={() => setActiveFilter(isActive ? "ALL" : status)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-all",
                  isActive
                    ? "border-[#E08E45]/60 bg-[#E08E45]/15 text-foreground"
                    : "border-transparent bg-muted/60 text-muted-foreground hover:text-foreground",
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} aria-hidden="true" />
                {meta.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        {floors.map((floor) => {
          const floorRooms = rooms.filter((r) => r.floor === floor)
          return (
            <div key={floor} className="flex items-center gap-2.5">
              <span className="w-7 shrink-0 font-mono text-[11px] font-semibold text-muted-foreground">
                {floor}
              </span>
              <div className="grid flex-1 grid-cols-4 gap-2 sm:grid-cols-8">
                {floorRooms.map((room) => {
                  const style = STATUS_STYLE[room.status]
                  const dimmed = activeFilter !== "ALL" && activeFilter !== room.status
                  return (
                    <button
                      key={room.roomNumber}
                      type="button"
                      onClick={() => onSelectRoom?.(room)}
                      title={`Room ${room.roomNumber} · ${style.label}${room.suiteType ? ` · ${room.suiteType}` : ""}`}
                      className={cn(
                        "ds-3d-keycap relative flex h-10 items-center justify-center rounded-xl border font-mono text-xs font-semibold tabular-nums",
                        style.tile,
                        dimmed && "opacity-25",
                      )}
                    >
                      <span
                        className={cn("absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full", style.dot)}
                        aria-hidden="true"
                      />
                      {room.roomNumber}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
