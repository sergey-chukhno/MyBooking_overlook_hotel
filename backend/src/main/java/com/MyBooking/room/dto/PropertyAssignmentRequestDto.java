package com.MyBooking.room.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record PropertyAssignmentRequestDto(
        @NotNull(message = "User publicId is required")
        UUID userPublicId,

        boolean primaryAssignment
) {}
