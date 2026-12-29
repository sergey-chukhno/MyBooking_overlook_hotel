package com.MyBooking.room.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.io.Serializable;
import java.util.Objects;

@Embeddable
public class VirtualSuiteComponentId implements Serializable {

    @Column(name = "virtual_suite_id", nullable = false)
    private Long virtualSuiteId;

    @Column(name = "room_id", nullable = false)
    private Long roomId;

    public VirtualSuiteComponentId() {}

    public VirtualSuiteComponentId(Long virtualSuiteId, Long roomId) {
        this.virtualSuiteId = virtualSuiteId;
        this.roomId = roomId;
    }

    public Long getVirtualSuiteId() { return virtualSuiteId; }
    public void setVirtualSuiteId(Long virtualSuiteId) { this.virtualSuiteId = virtualSuiteId; }

    public Long getRoomId() { return roomId; }
    public void setRoomId(Long roomId) { this.roomId = roomId; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof VirtualSuiteComponentId that)) return false;
        return Objects.equals(virtualSuiteId, that.virtualSuiteId) && Objects.equals(roomId, that.roomId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(virtualSuiteId, roomId);
    }
}
