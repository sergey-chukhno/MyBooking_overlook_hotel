package com.MyBooking.room.dto;

import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.RoomType;

import java.math.BigDecimal;
import java.util.UUID;

public record VirtualSuiteComponentDto(
        UUID roomPublicId,
        String number,
        RoomType roomType,
        String building,
        String wing,
        Integer floor,
        Integer capacity,
        BigDecimal price,
        String currency,
        RoomStatus status
) {
    public static VirtualSuiteComponentDto from(Room room) {
        return new VirtualSuiteComponentDto(
                room.getPublicId(),
                room.getNumber(),
                room.getRoomType(),
                room.getBuilding(),
                room.getWing(),
                room.getFloor(),
                room.getCapacity(),
                room.getPrice(),
                room.getCurrency(),
                room.getStatus()
        );
    }
}
