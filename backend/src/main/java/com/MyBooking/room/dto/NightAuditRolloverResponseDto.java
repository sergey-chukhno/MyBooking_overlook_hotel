package com.MyBooking.room.dto;

import java.util.UUID;

/**
 * P4-W4-T02: Response payload for property-scoped Night Audit stayover rollover (OC -> OD).
 */
public record NightAuditRolloverResponseDto(
    UUID propertyPublicId,
    int transitionedCount,
    String reason
) {}
