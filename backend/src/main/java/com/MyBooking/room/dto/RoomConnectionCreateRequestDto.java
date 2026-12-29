package com.MyBooking.room.dto;

import com.MyBooking.room.domain.RoomConnectionType;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public class RoomConnectionCreateRequestDto {

    @NotNull(message = "targetRoomPublicId is required")
    private UUID targetRoomPublicId;

    private RoomConnectionType connectionType = RoomConnectionType.INTERIOR_DOOR;

    public UUID getTargetRoomPublicId() { return targetRoomPublicId; }
    public void setTargetRoomPublicId(UUID targetRoomPublicId) { this.targetRoomPublicId = targetRoomPublicId; }

    public RoomConnectionType getConnectionType() { return connectionType; }
    public void setConnectionType(RoomConnectionType connectionType) { this.connectionType = connectionType; }
}
