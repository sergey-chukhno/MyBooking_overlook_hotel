package com.MyBooking.room.domain;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/**
 * P4-W4-T03 (V19): Tier B join mapping linking a {@link VirtualSuite} to its constituent rooms.
 */
@Entity
@Table(name = "virtual_suite_component", schema = "room")
public class VirtualSuiteComponent {

    @EmbeddedId
    private VirtualSuiteComponentId id;

    public VirtualSuiteComponent() {}

    public VirtualSuiteComponent(Long virtualSuiteId, Long roomId) {
        this.id = new VirtualSuiteComponentId(virtualSuiteId, roomId);
    }

    public VirtualSuiteComponentId getId() { return id; }
    public void setId(VirtualSuiteComponentId id) { this.id = id; }

    public Long getVirtualSuiteId() { return id != null ? id.getVirtualSuiteId() : null; }
    public Long getRoomId() { return id != null ? id.getRoomId() : null; }
}
