package com.MyBooking.room.domain;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/**
 * P4-W4-T03 (V19): Tier B join mapping assigning ABS attributes to physical rooms.
 */
@Entity
@Table(name = "room_attribute_assignment", schema = "room")
public class RoomAttributeAssignment {

    @EmbeddedId
    private RoomAttributeAssignmentId id;

    public RoomAttributeAssignment() {}

    public RoomAttributeAssignment(Long roomId, Long attributeId) {
        this.id = new RoomAttributeAssignmentId(roomId, attributeId);
    }

    public RoomAttributeAssignmentId getId() { return id; }
    public void setId(RoomAttributeAssignmentId id) { this.id = id; }

    public Long getRoomId() { return id != null ? id.getRoomId() : null; }
    public Long getAttributeId() { return id != null ? id.getAttributeId() : null; }
}
