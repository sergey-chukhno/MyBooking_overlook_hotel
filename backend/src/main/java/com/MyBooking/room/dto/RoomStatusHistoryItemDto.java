package com.MyBooking.room.dto;

import com.MyBooking.auth.domain.User;
import com.MyBooking.room.domain.OperationalRoomStatus;
import com.MyBooking.room.domain.Property;
import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.RoomStatusUpdate;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * P4-W4-T02: Audit timeline item for room operational status transitions.
 * Strictly exposes UUIDv7 external identifiers (zero internal BIGINT IDs).
 */
public record RoomStatusHistoryItemDto(
    UUID roomPublicId,
    UUID propertyPublicId,
    RoomStatus previousStatus,
    RoomStatus newStatus,
    OperationalRoomStatus previousOperationalStatus,
    OperationalRoomStatus newOperationalStatus,
    String reason,
    String notes,
    boolean automatic,
    UUID updatedByPublicId,
    String updatedByName,
    String updatedByEmail,
    LocalDateTime updatedAt
) {
    public static RoomStatusHistoryItemDto from(RoomStatusUpdate update, Property property) {
        User actor = update.getUpdatedBy();
        String actorName = null;
        if (actor != null) {
            String first = actor.getFirstName() != null ? actor.getFirstName().trim() : "";
            String last = actor.getLastName() != null ? actor.getLastName().trim() : "";
            String combined = (first + " " + last).trim();
            actorName = combined.isEmpty() ? actor.getEmail() : combined;
        }
        return new RoomStatusHistoryItemDto(
            update.getRoom() != null ? update.getRoom().getPublicId() : null,
            property != null ? property.getPublicId() : null,
            update.getPreviousStatus(),
            update.getNewStatus(),
            update.getPreviousOperationalStatus(),
            update.getNewOperationalStatus(),
            update.getUpdateReason(),
            update.getNotes(),
            Boolean.TRUE.equals(update.getIsAutomatic()),
            actor != null ? actor.getPublicId() : null,
            actorName,
            actor != null ? actor.getEmail() : null,
            update.getUpdatedAt()
        );
    }
}
