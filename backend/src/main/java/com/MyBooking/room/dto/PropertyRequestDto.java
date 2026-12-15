package com.MyBooking.room.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PropertyRequestDto(
        @NotBlank(message = "Property code is required")
        @Size(max = 32, message = "Property code must not exceed 32 characters")
        String code,

        @NotBlank(message = "Property name is required")
        @Size(max = 150, message = "Property name must not exceed 150 characters")
        String name,

        @Size(max = 100, message = "Brand must not exceed 100 characters")
        String brand,

        @Size(max = 64, message = "Timezone must not exceed 64 characters")
        String timezone,

        @Size(min = 3, max = 3, message = "Currency must be a 3-letter ISO code")
        String currency,

        @NotBlank(message = "Address is required")
        @Size(max = 255, message = "Address must not exceed 255 characters")
        String address,

        @Size(min = 2, max = 2, message = "Country code must be a 2-letter ISO code")
        String countryCode,

        Boolean active
) {}
