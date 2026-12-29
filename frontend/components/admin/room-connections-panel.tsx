"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowLeftRight, Plus, Unlink } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  roomMerchandisingApi,
  type Room,
  type RoomConnection,
  type RoomConnectionType,
} from "@/lib/api"
import { CONNECTION_TYPE_LABELS } from "@/lib/room-attribute-icons"

const CONNECTION_TYPES = Object.keys(CONNECTION_TYPE_LABELS) as RoomConnectionType[]

interface ConnectionPairRow {
  key: string
  roomA: Room
  roomB: Room
  connectionType: RoomConnectionType
}

function extractError(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const rec = err as {
      detail?: string
      message?: string
      response?: { detail?: string; message?: string; data?: { message?: string } }
    }
    return (
      rec.response?.detail ||
      rec.response?.message ||
      rec.response?.data?.message ||
      rec.detail ||
      rec.message ||
      fallback
    )
  }
  return fallback
}

async function fetchConnectionsBatched(
  rooms: Room[],
  chunkSize = 8,
): Promise<Array<{ room: Room; links: RoomConnection[] }>> {
  const results: Array<{ room: Room; links: RoomConnection[] }> = []
  for (let i = 0; i < rooms.length; i += chunkSize) {
    const chunk = rooms.slice(i, i + chunkSize)
    const chunkResults = await Promise.all(
      chunk.map(async (room) => {
        const links = await roomMerchandisingApi
          .getRoomConnections(room.publicId)
          .catch(() => [] as RoomConnection[])
        return { room, links }
      }),
    )
    results.push(...chunkResults)
  }
  return results
}

function buildConnectionPairs(
  results: Array<{ room: Room; links: RoomConnection[] }>,
  roomById: Map<string, Room>,
): ConnectionPairRow[] {
  const seen = new Set<string>()
  const deduped: ConnectionPairRow[] = []
  for (const { room, links } of results) {
    for (const link of links) {
      const ids = [room.publicId, link.targetRoomPublicId].sort()
      const key = `${ids[0]}:${ids[1]}`
      if (seen.has(key)) continue
      seen.add(key)
      const other = roomById.get(link.targetRoomPublicId)
      if (!other) continue
      const [first, second] =
        room.number.localeCompare(other.number) <= 0 ? [room, other] : [other, room]
      deduped.push({ key, roomA: first, roomB: second, connectionType: link.connectionType })
    }
  }
  deduped.sort((a, b) => a.roomA.number.localeCompare(b.roomA.number))
  return deduped
}

export function RoomConnectionsPanel({
  rooms,
  canEdit,
  roomsLoading = false,
}: {
  rooms: Room[]
  canEdit: boolean
  roomsLoading?: boolean
}) {
  const [pairs, setPairs] = useState<ConnectionPairRow[]>([])
  const [loadedRoomsKey, setLoadedRoomsKey] = useState<string | null>(null)
  const [sourceId, setSourceId] = useState("")
  const [targetId, setTargetId] = useState("")
  const [connectionType, setConnectionType] = useState<RoomConnectionType>("INTERIOR_DOOR")
  const [submitting, setSubmitting] = useState(false)
  const [removingKey, setRemovingKey] = useState<string | null>(null)

  const currentRoomsKey = useMemo(() => rooms.map((r) => r.publicId).join(","), [rooms])
  const roomById = useMemo(() => {
    const map = new Map<string, Room>()
    for (const r of rooms) map.set(r.publicId, r)
    return map
  }, [rooms])

  const loadConnections = useCallback(async () => {
    if (rooms.length === 0) {
      setPairs([])
      setLoadedRoomsKey(currentRoomsKey)
      return
    }
    const results = await fetchConnectionsBatched(rooms)
    setPairs(buildConnectionPairs(results, roomById))
    setLoadedRoomsKey(currentRoomsKey)
  }, [currentRoomsKey, roomById, rooms])

  useEffect(() => {
    if (rooms.length === 0) return
    let active = true
    fetchConnectionsBatched(rooms)
      .then((results) => {
        if (!active) return
        setPairs(buildConnectionPairs(results, roomById))
      })
      .finally(() => {
        if (active) setLoadedRoomsKey(currentRoomsKey)
      })
    return () => {
      active = false
    }
  }, [currentRoomsKey, roomById, rooms])

  const isLoading = roomsLoading || (rooms.length > 0 && loadedRoomsKey !== currentRoomsKey)
  const visiblePairs = rooms.length === 0 ? [] : pairs
  const effectiveSourceId = sourceId && roomById.has(sourceId) ? sourceId : ""
  const selectedSource = effectiveSourceId ? roomById.get(effectiveSourceId) : undefined
  const compatibleTargets = useMemo(
    () =>
      rooms.filter(
        (r) =>
          r.publicId !== effectiveSourceId &&
          (!selectedSource?.propertyPublicId || r.propertyPublicId === selectedSource.propertyPublicId),
      ),
    [rooms, selectedSource, effectiveSourceId],
  )
  const effectiveTargetId =
    targetId && compatibleTargets.some((r) => r.publicId === targetId) ? targetId : ""

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canEdit || !effectiveSourceId || !effectiveTargetId || submitting) return
    setSubmitting(true)
    try {
      await roomMerchandisingApi.createRoomConnection(
        effectiveSourceId,
        effectiveTargetId,
        connectionType,
      )
      toast.success("Rooms connected")
      setTargetId("")
      await loadConnections()
    } catch (err) {
      toast.error("Could not connect rooms", {
        description: extractError(err, "Rooms must be distinct and belong to the same hotel."),
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleRemove = async (pair: ConnectionPairRow) => {
    if (!canEdit || removingKey) return
    setRemovingKey(pair.key)
    try {
      await roomMerchandisingApi.deleteRoomConnection(pair.roomA.publicId, pair.roomB.publicId)
      toast.success(`Disconnected Room ${pair.roomA.number} and Room ${pair.roomB.number}`)
      await loadConnections()
    } catch (err) {
      toast.error("Could not remove connection", {
        description: extractError(
          err,
          "Remove or update any active virtual suite that depends on this connection first.",
        ),
      })
    } finally {
      setRemovingKey(null)
    }
  }

  return (
    <div className="space-y-5">
      {canEdit && rooms.length >= 2 && (
        <form
          onSubmit={handleConnect}
          className="rounded-xl border border-border bg-card p-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_200px_auto] gap-3 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="conn-room-a">Room A</Label>
              <Select
                value={effectiveSourceId}
                onValueChange={(v) => {
                  setSourceId(v)
                  if (v === targetId) setTargetId("")
                }}
              >
                <SelectTrigger id="conn-room-a" className="w-full">
                  <SelectValue placeholder="Select room" />
                </SelectTrigger>
                <SelectContent>
                  {rooms.map((r) => (
                    <SelectItem key={r.publicId} value={r.publicId}>
                      Room {r.number} {r.propertyCode ? `(${r.propertyCode})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="conn-room-b">Room B</Label>
              <Select
                value={effectiveTargetId}
                onValueChange={setTargetId}
                disabled={!effectiveSourceId}
              >
                <SelectTrigger id="conn-room-b" className="w-full">
                  <SelectValue placeholder="Select adjacent room" />
                </SelectTrigger>
                <SelectContent>
                  {compatibleTargets.map((r) => (
                    <SelectItem key={r.publicId} value={r.publicId}>
                      Room {r.number} {r.propertyCode ? `(${r.propertyCode})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="conn-type">Connection type</Label>
              <Select
                value={connectionType}
                onValueChange={(v) => setConnectionType(v as RoomConnectionType)}
              >
                <SelectTrigger id="conn-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONNECTION_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {CONNECTION_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="submit"
              disabled={!effectiveSourceId || !effectiveTargetId || submitting}
              className="ds-3d-copper-btn border-0"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              {submitting ? "Linking..." : "Add connection"}
            </Button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-md bg-muted/60" />
            ))}
          </div>
        ) : visiblePairs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">No connecting rooms linked yet</p>
            <p className="text-xs text-muted-foreground">
              Connect adjacent rooms in the same hotel so you can combine them into virtual suites.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                <th className="py-3 pl-5 pr-4">Connected rooms</th>
                <th className="py-3 px-4">Hotel</th>
                <th className="py-3 px-4">Type</th>
                {canEdit && <th className="py-3 pl-4 pr-5 text-right w-28">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visiblePairs.map((pair) => (
                <tr key={pair.key} className="hover:bg-muted/35 transition-colors">
                  <td className="py-3 pl-5 pr-4 font-medium text-foreground whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <span className="font-mono text-xs">{pair.roomA.number}</span>
                      <ArrowLeftRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      <span className="font-mono text-xs">{pair.roomB.number}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-muted-foreground whitespace-nowrap">
                    {pair.roomA.propertyCode || "—"}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground whitespace-nowrap">
                    {CONNECTION_TYPE_LABELS[pair.connectionType] ?? pair.connectionType}
                  </td>
                  {canEdit && (
                    <td className="py-3 pl-4 pr-5 text-right whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={removingKey === pair.key}
                        onClick={() => void handleRemove(pair)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Unlink className="h-3.5 w-3.5 mr-1.5" />
                        {removingKey === pair.key ? "Removing..." : "Disconnect"}
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
