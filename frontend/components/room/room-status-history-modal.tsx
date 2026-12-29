"use client"

import { useEffect, useState } from "react"
import { ArrowRight, Clock, History, X } from "lucide-react"
import { StatusBadge } from "@/components/ds"
import { Button } from "@/components/ui/button"
import {
  roomOperationalApi,
  type Room,
  type RoomStatusHistoryItem,
} from "@/lib/api"

interface RoomStatusHistoryModalProps {
  room: Room | null
  onClose: () => void
}

function formatTimestamp(raw: string): string {
  try {
    const dt = new Date(raw)
    if (Number.isNaN(dt.getTime())) return raw
    return dt.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
  } catch {
    return raw
  }
}

export function RoomStatusHistoryModal({ room, onClose }: RoomStatusHistoryModalProps) {
  const [fetchState, setFetchState] = useState<{
    room: Room
    items: RoomStatusHistoryItem[]
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!room) return
    const targetRoom = room
    let active = true
    roomOperationalApi
      .getStatusHistory(targetRoom.publicId, 0, 30)
      .then((res) => {
        if (!active) return
        setFetchState({
          room: targetRoom,
          items: Array.isArray(res?.content) ? res.content : [],
          error: null,
        })
      })
      .catch((err) => {
        if (!active) return
        const apiErr = err as { response?: { detail?: string }; detail?: string; message?: string }
        setFetchState({
          room: targetRoom,
          items: [],
          error:
            apiErr?.response?.detail ||
            apiErr?.detail ||
            apiErr?.message ||
            "Unable to load room status history.",
        })
      })
    return () => {
      active = false
    }
  }, [room])

  const handleClose = () => {
    setFetchState(null)
    onClose()
  }

  const isCurrentRoomLoaded = Boolean(room && fetchState?.room === room)
  const loading = Boolean(room) && !isCurrentRoomLoaded
  const items = isCurrentRoomLoaded ? (fetchState?.items ?? []) : []
  const error = isCurrentRoomLoaded ? (fetchState?.error ?? null) : null

  if (!room) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Status History for Room ${room.number}`}
    >
      <div className="ds-3d-card flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[22px]">
        <div className="flex items-start justify-between gap-3 border-b border-border/70 p-5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E08E45]/35 bg-[#E08E45]/12 text-[#E08E45]">
              <History className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-foreground">
                Status History · Room {room.number}
              </h2>
              <p className="text-xs text-muted-foreground">
                {room.propertyCode ? `${room.propertyCode} · ` : ""}
                Auditable 7-state transition timeline
              </p>
            </div>
          </div>
          <Button type="button" variant="ghost" size="icon" className="rounded-xl" onClick={handleClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading && (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/60" />
              ))}
            </div>
          )}

          {!loading && error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {!loading && !error && items.length === 0 && (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 py-12 text-center">
              <Clock className="mb-2 h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">No status transitions recorded yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Future operational transitions, holds, and Night Audit rollovers will appear here.
              </p>
            </div>
          )}

          {!loading && !error && items.length > 0 && (
            <ol className="space-y-2.5">
              {items.map((item, idx) => {
                const prevCode = item.previousOperationalStatus ?? item.previousStatus
                const nextCode = item.newOperationalStatus ?? item.newStatus
                return (
                  <li
                    key={`${item.updatedAt}-${idx}`}
                    className="rounded-xl border border-border/70 bg-muted/30 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={prevCode} showCode={Boolean(item.previousOperationalStatus)} />
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                        <StatusBadge status={nextCode} showCode={Boolean(item.newOperationalStatus)} />
                        {item.automatic && (
                          <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-sky-700 dark:text-sky-300">
                            AUTO
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatTimestamp(item.updatedAt)}
                      </span>
                    </div>

                    {item.reason && (
                      <p className="text-xs font-medium text-foreground">{item.reason}</p>
                    )}
                    {item.notes && (
                      <p className="text-xs text-muted-foreground">{item.notes}</p>
                    )}

                    <p className="font-mono text-[10px] text-muted-foreground">
                      Actor: {item.updatedByName || "System"}
                      {item.updatedByEmail ? ` (${item.updatedByEmail})` : ""}
                    </p>
                  </li>
                )
              })}
            </ol>
          )}
        </div>

        <div className="border-t border-border/70 p-4 flex justify-end">
          <Button variant="outline" className="rounded-xl" onClick={handleClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
