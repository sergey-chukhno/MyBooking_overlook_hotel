package com.MyBooking.room.dto;

import com.MyBooking.room.domain.RoomAttribute;
import com.MyBooking.room.domain.RoomAttributeCategory;

import java.math.BigDecimal;
import java.util.UUID;

public record RoomAttributeSummaryDto(
        UUID publicId,
        String code,
        String name,
        RoomAttributeCategory category,
        BigDecimal supplementPrice,
        String currency,
        String iconKey
) {
    public static RoomAttributeSummaryDto from(RoomAttribute attr) {
        return new RoomAttributeSummaryDto(
                attr.getPublicId(),
                attr.getCode(),
                attr.getName(),
                attr.getCategory(),
                attr.getSupplementPrice(),
                attr.getCurrency(),
                attr.getIconKey()
        );
    }
}
