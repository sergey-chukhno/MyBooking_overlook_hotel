package com.MyBooking.room.dto;

import com.MyBooking.room.domain.VirtualSuite;

import java.math.BigDecimal;
import java.util.UUID;

public record VirtualSuiteSummaryDto(
        UUID publicId,
        String code,
        String name,
        BigDecimal price,
        String currency,
        Integer capacity,
        boolean active
) {
    public static VirtualSuiteSummaryDto from(VirtualSuite suite) {
        return new VirtualSuiteSummaryDto(
                suite.getPublicId(),
                suite.getCode(),
                suite.getName(),
                suite.getPrice(),
                suite.getCurrency(),
                suite.getCapacity(),
                suite.isActive()
        );
    }
}
