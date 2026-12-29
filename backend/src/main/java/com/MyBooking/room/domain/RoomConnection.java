package com.MyBooking.room.domain;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotNull;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

/**
 * P4-W4-T03 (V19): Tier B canonical undirected room-to-room physical connection.
 * Always stores {@code roomAId < roomBId} within the same {@code propertyId}.
 */
@Entity
@Table(
    name = "room_connection",
    schema = "room",
    uniqueConstraints = @UniqueConstraint(name = "uq_room_connection_pair", columnNames = {"room_a_id", "room_b_id"})
)
public class RoomConnection {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotNull
    @Column(name = "property_id", nullable = false)
    private Long propertyId;

    @NotNull
    @Column(name = "room_a_id", nullable = false)
    private Long roomAId;

    @NotNull
    @Column(name = "room_b_id", nullable = false)
    private Long roomBId;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(name = "connection_type", nullable = false, length = 32)
    private RoomConnectionType connectionType = RoomConnectionType.INTERIOR_DOOR;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public RoomConnection() {}

    public RoomConnection(Long propertyId, Long firstRoomId, Long secondRoomId, RoomConnectionType connectionType) {
        if (firstRoomId == null || secondRoomId == null || firstRoomId.equals(secondRoomId)) {
            throw new IllegalArgumentException("A room connection must link two distinct rooms");
        }
        this.propertyId = propertyId;
        this.roomAId = Math.min(firstRoomId, secondRoomId);
        this.roomBId = Math.max(firstRoomId, secondRoomId);
        this.connectionType = connectionType != null ? connectionType : RoomConnectionType.INTERIOR_DOOR;
    }

    public Long getOtherRoomId(Long roomId) {
        if (roomAId != null && roomAId.equals(roomId)) return roomBId;
        if (roomBId != null && roomBId.equals(roomId)) return roomAId;
        return null;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Long getPropertyId() { return propertyId; }
    public void setPropertyId(Long propertyId) { this.propertyId = propertyId; }

    public Long getRoomAId() { return roomAId; }
    public void setRoomAId(Long roomAId) { this.roomAId = roomAId; }

    public Long getRoomBId() { return roomBId; }
    public void setRoomBId(Long roomBId) { this.roomBId = roomBId; }

    public RoomConnectionType getConnectionType() { return connectionType; }
    public void setConnectionType(RoomConnectionType connectionType) { this.connectionType = connectionType; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
