package com.MyBooking.room.dto;

import com.MyBooking.room.domain.Property;
import com.MyBooking.room.domain.VirtualSuite;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record VirtualSuiteDto(
        UUID publicId,
        UUID propertyPublicId,
        String propertyCode,
        String propertyName,
        String code,
        String name,
        String description,
        BigDecimal price,
        String currency,
        Integer capacity,
        boolean active,
        Boolean available,
        List<VirtualSuiteComponentDto> components,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static VirtualSuiteDto from(
            VirtualSuite suite,
            Property property,
            Boolean available,
            List<VirtualSuiteComponentDto> components
    ) {
        return new VirtualSuiteDto(
                suite.getPublicId(),
                property != null ? property.getPublicId() : null,
                property != null ? property.getCode() : null,
                property != null ? property.getName() : null,
                suite.getCode(),
                suite.getName(),
                suite.getDescription(),
                suite.getPrice(),
                suite.getCurrency(),
                suite.getCapacity(),
                suite.isActive(),
                available,
                components != null ? components : List.of(),
                suite.getCreatedAt(),
                suite.getUpdatedAt()
        );
    }
}
