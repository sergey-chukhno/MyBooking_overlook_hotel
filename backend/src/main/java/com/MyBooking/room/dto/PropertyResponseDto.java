package com.MyBooking.room.dto;

import com.MyBooking.room.domain.Property;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * External UUIDv7 response DTO for {@link Property} (zero internal Long IDs exposed per ADR-0021).
 */
public record PropertyResponseDto(
        UUID publicId,
        String code,
        String name,
        String brand,
        String timezone,
        String currency,
        String address,
        String countryCode,
        boolean active,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static PropertyResponseDto from(Property property) {
        return new PropertyResponseDto(
                property.getPublicId(),
                property.getCode(),
                property.getName(),
                property.getBrand(),
                property.getTimezone(),
                property.getCurrency(),
                property.getAddress(),
                property.getCountryCode(),
                property.isActive(),
                property.getCreatedAt(),
                property.getUpdatedAt()
        );
    }
}
