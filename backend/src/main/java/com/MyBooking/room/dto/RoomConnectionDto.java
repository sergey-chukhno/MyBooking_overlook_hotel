package com.MyBooking.room.dto;

import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomConnectionType;
import com.MyBooking.room.domain.RoomType;

import java.math.BigDecimal;
import java.util.UUID;

public record RoomConnectionDto(
        UUID targetRoomPublicId,
        String targetRoomNumber,
        RoomType targetRoomType,
        String building,
        String wing,
        Integer floor,
        Integer capacity,
        BigDecimal price,
        String currency,
        RoomConnectionType connectionType
) {
    public static RoomConnectionDto from(Room target, RoomConnectionType connectionType) {
        return new RoomConnectionDto(
                target.getPublicId(),
                target.getNumber(),
                target.getRoomType(),
                target.getBuilding(),
                target.getWing(),
                target.getFloor(),
                target.getCapacity(),
                target.getPrice(),
                target.getCurrency(),
                connectionType
        );
    }
}
