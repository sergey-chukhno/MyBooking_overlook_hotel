"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Box,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import {
  ROOM_PHOTO_TYPES,
  ROOM_PHOTO_TYPE_LABELS,
  roomMediaApi,
  type Room,
  type RoomPhoto,
  type RoomPhotoType,
} from "@/lib/api"
import {
  CURATED_HOTEL_GALLERY_ASSETS,
  getSuiteImage,
  isLocalHotelMediaPath,
  isSafeRoomMediaUrl,
} from "@/lib/hotel-media"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

const MAX_PHOTOS_PER_ROOM = 30
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/

interface RoomGalleryManagerModalProps {
  room: Room | null
  canEdit: boolean
  onClose: () => void
  onGalleryChanged: (roomPublicId: string, activePhotos: RoomPhoto[]) => void
}

function extractApiError(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const record = err as {
      detail?: string
      message?: string
      response?: { detail?: string; message?: string; data?: { message?: string } }
    }
    return (
      record.response?.detail ||
      record.response?.message ||
      record.response?.data?.message ||
      record.detail ||
      record.message ||
      fallback
    )
  }
  return fallback
}

function activeSorted(photos: RoomPhoto[]): RoomPhoto[] {
  return photos
    .filter((photo) => photo.isActive)
    .slice()
    .sort((a, b) => a.displayOrder - b.displayOrder)
}

/**
 * P4-W4-T04 (DS-001 Variant C2/C4):
 * Room Gallery Manager modal supporting full active + inactive photo listing
 * (`includeInactive=true` so atomic `PATCH /reorder` always submits the complete set),
 * curated local hotel asset quick-picker, live OWASP Safe-URL validation/preview,
 * single-primary promotion, visibility toggle, inline metadata edits, and delete confirm.
 */
export function RoomGalleryManagerModal({
  room,
  canEdit,
  onClose,
  onGalleryChanged,
}: RoomGalleryManagerModalProps) {
  if (!room) return null
  return (
    <RoomGalleryManagerContent
      key={room.publicId}
      room={room}
      canEdit={canEdit}
      onClose={onClose}
      onGalleryChanged={onGalleryChanged}
    />
  )
}

function RoomGalleryManagerContent({
  room,
  canEdit,
  onClose,
  onGalleryChanged,
}: {
  room: Room
  canEdit: boolean
  onClose: () => void
  onGalleryChanged: (roomPublicId: string, activePhotos: RoomPhoto[]) => void
}) {
  const [photos, setPhotos] = useState<RoomPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [reordering, setReordering] = useState(false)
  const [adding, setAdding] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({})

  // Add photo form
  const [newUrl, setNewUrl] = useState("")
  const [newCaption, setNewCaption] = useState("")
  const [newType, setNewType] = useState<RoomPhotoType>("STANDARD")
  const [newPrimary, setNewPrimary] = useState(false)
  const [newActive, setNewActive] = useState(true)

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editUrl, setEditUrl] = useState("")
  const [editCaption, setEditCaption] = useState("")
  const [editType, setEditType] = useState<RoomPhotoType>("STANDARD")

  const loadGallery = useCallback(async (roomPublicId: string) => {
    setLoading(true)
    setError(null)
    try {
      // Always request includeInactive=true so atomic PATCH /reorder sends the complete room photo list
      const list = await roomMediaApi.listPhotos(roomPublicId, true)
      const ordered = (Array.isArray(list) ? list : [])
        .slice()
        .sort((a, b) => a.displayOrder - b.displayOrder)
      setPhotos(ordered)
      return ordered
    } catch (err) {
      setError(extractApiError(err, "Unable to load gallery photos for this room."))
      setPhotos([])
      return []
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const roomPublicId = room.publicId
    roomMediaApi
      .listPhotos(roomPublicId, true)
      .then((list) => {
        if (!active) return
        const ordered = (Array.isArray(list) ? list : [])
          .slice()
          .sort((a, b) => a.displayOrder - b.displayOrder)
        setPhotos(ordered)
      })
      .catch((err) => {
        if (!active) return
        setError(extractApiError(err, "Unable to load gallery photos for this room."))
        setPhotos([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [room.publicId])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  const trimmedNewUrl = newUrl.trim()
  const newUrlValid = useMemo(
    () => Boolean(trimmedNewUrl) && isSafeRoomMediaUrl(trimmedNewUrl, newType),
    [trimmedNewUrl, newType],
  )
  const canRenderLivePreview = useMemo(
    () => newUrlValid && newType !== "MODEL_3D_GLB" && isLocalHotelMediaPath(trimmedNewUrl, newType),
    [newUrlValid, newType, trimmedNewUrl],
  )
  const trimmedEditUrl = editUrl.trim()
  const editUrlValid = useMemo(
    () => Boolean(trimmedEditUrl) && isSafeRoomMediaUrl(trimmedEditUrl, editType),
    [trimmedEditUrl, editType],
  )
  const newCaptionInvalid = CONTROL_CHAR_RE.test(newCaption)
  const editCaptionInvalid = CONTROL_CHAR_RE.test(editCaption)

  const isMutating = Boolean(busyId) || reordering || adding
  const fallbackImg = getSuiteImage(room.roomType)
  const atLimit = photos.length >= MAX_PHOTOS_PER_ROOM

  const refreshAndNotify = async () => {
    const updated = await loadGallery(room.publicId)
    onGalleryChanged(room.publicId, activeSorted(updated))
  }

  const handleAddPhoto = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEdit || isMutating || atLimit) return
    if (!newUrlValid) {
      toast.error("Please enter a safe local /images/hotel/ path or allowlisted https:// media URL.")
      return
    }
    if (newCaptionInvalid) {
      toast.error("Caption must not contain control characters.")
      return
    }
    setAdding(true)
    try {
      await roomMediaApi.addPhoto(room.publicId, {
        photoUrl: trimmedNewUrl,
        caption: newCaption.trim() || null,
        photoType: newType,
        isPrimary: newActive ? newPrimary : false,
        isActive: newActive,
      })
      toast.success(`Added photo to Room ${room.number}`)
      setNewUrl("")
      setNewCaption("")
      setNewType("STANDARD")
      setNewPrimary(false)
      setNewActive(true)
      await refreshAndNotify()
    } catch (err) {
      toast.error("Failed to add photo", {
        description: extractApiError(err, "Verify URL allowlist and photo limit (max 30)."),
      })
    } finally {
      setAdding(false)
    }
  }

  const handleSetPrimary = async (photo: RoomPhoto) => {
    if (!canEdit || isMutating || !photo.isActive || photo.isPrimary) return
    setBusyId(photo.publicId)
    try {
      await roomMediaApi.updatePhoto(room.publicId, photo.publicId, { isPrimary: true })
      toast.success(`Set primary photo for Room ${room.number}`)
      await refreshAndNotify()
    } catch (err) {
      toast.error("Failed to set primary photo", {
        description: extractApiError(err, "Please try again."),
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleActive = async (photo: RoomPhoto) => {
    if (!canEdit || isMutating) return
    setBusyId(photo.publicId)
    try {
      await roomMediaApi.updatePhoto(room.publicId, photo.publicId, {
        isActive: !photo.isActive,
      })
      toast.success(
        photo.isActive
          ? "Photo hidden from guest portal"
          : "Photo restored to guest gallery",
      )
      await refreshAndNotify()
    } catch (err) {
      toast.error("Failed to update photo visibility", {
        description: extractApiError(err, "Please try again."),
      })
    } finally {
      setBusyId(null)
    }
  }

  const startEdit = (photo: RoomPhoto) => {
    setEditingId(photo.publicId)
    setConfirmDeleteId(null)
    setEditUrl(photo.photoUrl)
    setEditCaption(photo.caption ?? "")
    const normalizedType = (photo.photoType ?? "STANDARD").toUpperCase() as RoomPhotoType
    setEditType(ROOM_PHOTO_TYPES.includes(normalizedType) ? normalizedType : "STANDARD")
  }

  const handleSaveEdit = async (photo: RoomPhoto) => {
    if (!canEdit || isMutating) return
    if (!editUrlValid) {
      toast.error("Please enter a valid safe media URL matching the selected type.")
      return
    }
    if (editCaptionInvalid) {
      toast.error("Caption must not contain control characters.")
      return
    }
    setBusyId(photo.publicId)
    try {
      await roomMediaApi.updatePhoto(room.publicId, photo.publicId, {
        photoUrl: trimmedEditUrl,
        caption: editCaption.trim(),
        photoType: editType,
      })
      toast.success("Photo details updated")
      setEditingId(null)
      await refreshAndNotify()
    } catch (err) {
      toast.error("Failed to update photo", {
        description: extractApiError(err, "Please check URL and caption."),
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleMove = async (index: number, direction: -1 | 1) => {
    if (!canEdit || isMutating) return
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= photos.length) return
    const reordered = photos.slice()
    const [moved] = reordered.splice(index, 1)
    reordered.splice(targetIndex, 0, moved)

    setReordering(true)
    try {
      const saved = await roomMediaApi.reorderPhotos(
        room.publicId,
        reordered.map((p) => p.publicId),
      )
      const ordered = (Array.isArray(saved) ? saved : reordered)
        .slice()
        .sort((a, b) => a.displayOrder - b.displayOrder)
      setPhotos(ordered)
      onGalleryChanged(room.publicId, activeSorted(ordered))
    } catch (err) {
      toast.error("Failed to reorder gallery", {
        description: extractApiError(err, "Reloading gallery order."),
      })
      await loadGallery(room.publicId)
    } finally {
      setReordering(false)
    }
  }

  const handleDelete = async (photo: RoomPhoto) => {
    if (!canEdit || isMutating) return
    setBusyId(photo.publicId)
    try {
      await roomMediaApi.deletePhoto(room.publicId, photo.publicId)
      toast.success("Photo removed from gallery")
      setConfirmDeleteId(null)
      await refreshAndNotify()
    } catch (err) {
      toast.error("Failed to delete photo", {
        description: extractApiError(err, "Please try again."),
      })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Gallery manager for Room ${room.number}`}
      onClick={onClose}
    >
      <div
        className="ds-3d-card flex w-full max-w-3xl max-h-[90vh] flex-col overflow-hidden rounded-[22px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="space-y-1 min-w-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-copper)]">
              Media Gallery · {room.propertyCode || "Suite Inventory"}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-xl font-bold text-foreground truncate">
                Room {room.number} · {room.roomType}
              </h2>
              <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-foreground">
                {photos.length} / {MAX_PHOTOS_PER_ROOM} photos
              </span>
              {!canEdit && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  <Lock className="h-3 w-3" />
                  Read-Only
                </span>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full shrink-0"
            aria-label="Close gallery manager"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {!canEdit && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-foreground">
              <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Read-only inspection mode. Only Super Admins and Property Managers assigned to this property can modify room media.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Ordered Photo List */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Gallery Order (1..{photos.length || 0})
              </h3>
              {canEdit && photos.length > 1 && (
                <span className="text-[11px] text-muted-foreground">
                  Use arrows to reorder atomically
                </span>
              )}
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-muted/60 animate-pulse" />
                ))}
              </div>
            ) : photos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-8 text-center space-y-2">
                <ImageIcon className="h-7 w-7 mx-auto text-muted-foreground" />
                <p className="text-sm font-medium text-foreground">No custom photos uploaded yet</p>
                <p className="text-xs text-muted-foreground">
                  The guest portal displays the default suite photography until you add gallery assets below.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {photos.map((photo, index) => {
                  const typeKey = (photo.photoType ?? "STANDARD").toUpperCase()
                  const typeLabel = ROOM_PHOTO_TYPE_LABELS[typeKey] ?? typeKey
                  const isModel = typeKey === "MODEL_3D_GLB"
                  const isBusy = isMutating
                  const isEditing = editingId === photo.publicId
                  const isConfirmingDelete = confirmDeleteId === photo.publicId
                  const safePreview =
                    !isModel &&
                    !brokenUrls[photo.photoUrl] &&
                    isSafeRoomMediaUrl(photo.photoUrl, photo.photoType)

                  return (
                    <div
                      key={photo.publicId}
                      className={cn(
                        "rounded-2xl border bg-card p-3 transition-colors",
                        photo.isPrimary && photo.isActive
                          ? "border-[var(--accent-copper)]/60 bg-[var(--accent-copper)]/5"
                          : "border-border",
                        !photo.isActive && "opacity-75",
                      )}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                        {/* Thumbnail */}
                        <div className="relative h-20 w-full sm:w-28 shrink-0 overflow-hidden rounded-xl border border-border bg-muted flex items-center justify-center">
                          {isModel ? (
                            <div className="flex flex-col items-center gap-1 text-muted-foreground">
                              <Box className="h-5 w-5 text-[var(--accent-copper)]" />
                              <span className="font-mono text-[9px] uppercase">GLB 3D</span>
                            </div>
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={safePreview ? photo.photoUrl : fallbackImg}
                              alt={photo.caption || `Photo ${photo.displayOrder}`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenUrls((prev) =>
                                  prev[photo.photoUrl] ? prev : { ...prev, [photo.photoUrl]: true },
                                )
                              }
                              className="h-full w-full object-cover"
                            />
                          )}
                          <span className="absolute top-1.5 left-1.5 inline-flex items-center rounded-full bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-white">
                            #{photo.displayOrder}
                          </span>
                        </div>

                        {/* Details */}
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {photo.isPrimary && photo.isActive && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-copper)]/40 bg-[var(--accent-copper)]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-copper)]">
                                <Star className="h-2.5 w-2.5 fill-current" />
                                Primary
                              </span>
                            )}
                            {!photo.isActive && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                <EyeOff className="h-2.5 w-2.5" />
                                Hidden
                              </span>
                            )}
                            <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide text-foreground">
                              {typeLabel}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-foreground truncate">
                            {photo.caption || "Untitled photo"}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground truncate">
                            {photo.photoUrl}
                          </p>
                        </div>

                        {/* Row Actions */}
                        {canEdit && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-8 w-8 rounded-lg"
                              disabled={isBusy || index === 0}
                              title="Move up"
                              aria-label={`Move photo ${photo.displayOrder} up`}
                              onClick={() => void handleMove(index, -1)}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-8 w-8 rounded-lg"
                              disabled={isBusy || index === photos.length - 1}
                              title="Move down"
                              aria-label={`Move photo ${photo.displayOrder} down`}
                              onClick={() => void handleMove(index, 1)}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </Button>
                            {photo.isActive && !photo.isPrimary && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 rounded-lg text-xs"
                                disabled={isBusy}
                                title="Set as primary hero image"
                                onClick={() => void handleSetPrimary(photo)}
                              >
                                <Star className="h-3.5 w-3.5 mr-1" />
                                Primary
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-8 w-8 rounded-lg"
                              disabled={isBusy}
                              title={photo.isActive ? "Hide from guest portal" : "Show in guest portal"}
                              aria-label={photo.isActive ? "Hide photo" : "Show photo"}
                              onClick={() => void handleToggleActive(photo)}
                            >
                              {photo.isActive ? (
                                <Eye className="h-3.5 w-3.5" />
                              ) : (
                                <EyeOff className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-8 w-8 rounded-lg"
                              disabled={isBusy}
                              title="Edit caption, type, or URL"
                              aria-label="Edit photo"
                              onClick={() => (isEditing ? setEditingId(null) : startEdit(photo))}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  className="h-8 rounded-lg text-xs"
                                  disabled={isBusy}
                                  onClick={() => void handleDelete(photo)}
                                >
                                  Confirm
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 rounded-lg text-xs"
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-8 w-8 rounded-lg text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                                disabled={isBusy}
                                title="Delete photo"
                                aria-label="Delete photo"
                                onClick={() => setConfirmDeleteId(photo.publicId)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Inline Edit Panel */}
                      {canEdit && isEditing && (
                        <div className="mt-3 pt-3 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1 sm:col-span-2">
                            <Label className="text-xs">Safe Media URL</Label>
                            <Input
                              value={editUrl}
                              maxLength={500}
                              onChange={(e) => setEditUrl(e.target.value)}
                              className="rounded-xl font-mono text-xs"
                            />
                            {!editUrlValid && (
                              <p className="text-[11px] text-rose-600 dark:text-rose-400">
                                Must be a normalized /images/hotel/… path or valid https:// FQDN matching the selected type.
                              </p>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Caption</Label>
                            <Input
                              value={editCaption}
                              maxLength={200}
                              placeholder="Editorial photo caption"
                              onChange={(e) => setEditCaption(e.target.value)}
                              className="rounded-xl text-xs"
                            />
                            {editCaptionInvalid && (
                              <p className="text-[11px] text-rose-600 dark:text-rose-400">
                                Caption must not contain control characters.
                              </p>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Media Type</Label>
                            <Select
                              value={editType}
                              onValueChange={(value) => setEditType(value as RoomPhotoType)}
                            >
                              <SelectTrigger className="rounded-xl text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {ROOM_PHOTO_TYPES.map((type) => (
                                  <SelectItem key={type} value={type}>
                                    {ROOM_PHOTO_TYPE_LABELS[type]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="sm:col-span-2 flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="rounded-lg"
                              onClick={() => setEditingId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={!editUrlValid || editCaptionInvalid || isBusy}
                              onClick={() => void handleSaveEdit(photo)}
                              className="ds-3d-copper-btn rounded-lg border-0 font-semibold"
                            >
                              Save Changes
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Add Photo Form */}
          {canEdit && (
            <form
              onSubmit={handleAddPhoto}
              className="rounded-2xl border border-border bg-muted/25 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Add Photo or 3D/360 Hook
                </h3>
                {atLimit && (
                  <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    Maximum of {MAX_PHOTOS_PER_ROOM} photos reached
                  </span>
                )}
              </div>

              {/* Curated Local Asset Quick-Picker */}
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Curated local alpine assets</p>
                <div className="flex flex-wrap gap-1.5">
                  {CURATED_HOTEL_GALLERY_ASSETS.map((asset) => {
                    const selected = trimmedNewUrl === asset.url
                    return (
                      <button
                        key={asset.url}
                        type="button"
                        onClick={() => {
                          setNewUrl(asset.url)
                          setNewType(asset.defaultType)
                          if (!newCaption.trim()) {
                            setNewCaption(`${asset.label} — Room ${room.number}`)
                          }
                        }}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                          selected
                            ? "border-[var(--accent-copper)] bg-[var(--accent-copper)]/15 text-foreground"
                            : "border-border bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={asset.url}
                          alt={asset.label}
                          referrerPolicy="no-referrer"
                          className="h-4 w-4 rounded-full object-cover"
                        />
                        {asset.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-start">
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="gallery-new-url" className="text-xs">
                      Photo URL *
                    </Label>
                    <Input
                      id="gallery-new-url"
                      value={newUrl}
                      maxLength={500}
                      placeholder="/images/hotel/suite-deluxe.jpg"
                      onChange={(e) => setNewUrl(e.target.value)}
                      className="rounded-xl font-mono text-xs"
                    />
                    {trimmedNewUrl && !newUrlValid && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        Rejected by Safe-URL policy. Use /images/hotel/… or an allowlisted https:// domain (.jpg, .jpeg, .png, .webp, .avif; .glb for 3D only).
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="gallery-new-caption" className="text-xs">
                        Caption
                      </Label>
                      <Input
                        id="gallery-new-caption"
                        value={newCaption}
                        maxLength={200}
                        placeholder="Panoramic alpine mountain view"
                        onChange={(e) => setNewCaption(e.target.value)}
                        className="rounded-xl text-xs"
                      />
                      {newCaptionInvalid && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">
                          Caption must not contain control characters.
                        </p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="gallery-new-type" className="text-xs">
                        Media Type
                      </Label>
                      <Select
                        value={newType}
                        onValueChange={(value) => setNewType(value as RoomPhotoType)}
                      >
                        <SelectTrigger id="gallery-new-type" className="rounded-xl text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROOM_PHOTO_TYPES.map((type) => (
                            <SelectItem key={type} value={type}>
                              {ROOM_PHOTO_TYPE_LABELS[type]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Live Safe-URL Preview (local paths only — zero pre-submit external requests) */}
                <div className="h-24 w-full sm:w-32 shrink-0 overflow-hidden rounded-xl border border-border bg-muted flex items-center justify-center p-2 text-center">
                  {newUrlValid ? (
                    newType === "MODEL_3D_GLB" ? (
                      <div className="flex flex-col items-center gap-1 text-muted-foreground">
                        <Box className="h-5 w-5 text-[var(--accent-copper)]" />
                        <span className="font-mono text-[9px] uppercase">Valid 3D</span>
                      </div>
                    ) : canRenderLivePreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={trimmedNewUrl}
                        alt="New photo preview"
                        referrerPolicy="no-referrer"
                        className="h-full w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-muted-foreground">
                        <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                        <span className="font-mono text-[9px] uppercase leading-tight">
                          HTTPS · Verified on save
                        </span>
                      </div>
                    )
                  ) : (
                    <span className="font-mono text-[10px] uppercase text-muted-foreground">
                      Preview
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newActive}
                      onChange={(e) => {
                        const checked = e.target.checked
                        setNewActive(checked)
                        if (!checked) setNewPrimary(false)
                      }}
                      className="rounded border-border accent-[var(--accent-copper)]"
                    />
                    Active on guest portal
                  </label>
                  <label
                    className={cn(
                      "inline-flex items-center gap-2",
                      newActive ? "cursor-pointer" : "opacity-50 cursor-not-allowed",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={newActive && newPrimary}
                      disabled={!newActive}
                      onChange={(e) => setNewPrimary(e.target.checked)}
                      className="rounded border-border accent-[var(--accent-copper)]"
                    />
                    Set as primary hero
                  </label>
                </div>

                <Button
                  type="submit"
                  disabled={!newUrlValid || newCaptionInvalid || isMutating || atLimit}
                  className="ds-3d-copper-btn rounded-xl border-0 font-semibold"
                >
                  <Plus className="h-4 w-4 mr-1.5" />
                  {adding ? "Adding..." : "Add Photo"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
