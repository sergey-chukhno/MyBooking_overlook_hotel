package com.MyBooking.room.dto;

import com.MyBooking.room.domain.RoomAttribute;
import com.MyBooking.room.domain.RoomAttributeCategory;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

public record RoomAttributeDto(
        UUID publicId,
        String code,
        String name,
        RoomAttributeCategory category,
        BigDecimal supplementPrice,
        String currency,
        String iconKey,
        boolean active,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static RoomAttributeDto from(RoomAttribute attr) {
        return new RoomAttributeDto(
                attr.getPublicId(),
                attr.getCode(),
                attr.getName(),
                attr.getCategory(),
                attr.getSupplementPrice(),
                attr.getCurrency(),
                attr.getIconKey(),
                attr.isActive(),
                attr.getCreatedAt(),
                attr.getUpdatedAt()
        );
    }
}
