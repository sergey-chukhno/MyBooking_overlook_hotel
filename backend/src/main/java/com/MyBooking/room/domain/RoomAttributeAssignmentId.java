package com.MyBooking.room.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.io.Serializable;
import java.util.Objects;

@Embeddable
public class RoomAttributeAssignmentId implements Serializable {

    @Column(name = "room_id", nullable = false)
    private Long roomId;

    @Column(name = "attribute_id", nullable = false)
    private Long attributeId;

    public RoomAttributeAssignmentId() {}

    public RoomAttributeAssignmentId(Long roomId, Long attributeId) {
        this.roomId = roomId;
        this.attributeId = attributeId;
    }

    public Long getRoomId() { return roomId; }
    public void setRoomId(Long roomId) { this.roomId = roomId; }

    public Long getAttributeId() { return attributeId; }
    public void setAttributeId(Long attributeId) { this.attributeId = attributeId; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof RoomAttributeAssignmentId that)) return false;
        return Objects.equals(roomId, that.roomId) && Objects.equals(attributeId, that.attributeId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(roomId, attributeId);
    }
}
