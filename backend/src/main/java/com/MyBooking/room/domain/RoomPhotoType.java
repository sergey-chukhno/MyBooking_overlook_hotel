package com.MyBooking.room.domain;

import com.MyBooking.common.exception.BusinessRuleException;

import java.util.Arrays;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * P4-W4-T04 (V20): Allowed media classifications for {@code room.room_photo.photo_type}.
 * Reserves {@code FLOORPLAN_2D}, {@code PANORAMA_360}, and {@code MODEL_3D_GLB} for
 * staged Phase 7 interactive 3D/360 room tours.
 */
public enum RoomPhotoType {
    STANDARD,
    EXTERIOR,
    BATHROOM,
    VIEW,
    AMENITY,
    FLOORPLAN_2D,
    PANORAMA_360,
    MODEL_3D_GLB;

    private static final String ALLOWED_VALUES = Arrays.stream(values())
            .map(Enum::name)
            .collect(Collectors.joining(", "));

    public static RoomPhotoType parseOrThrow(String raw) {
        if (raw == null || raw.isBlank()) {
            return STANDARD;
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT);
        try {
            return RoomPhotoType.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new BusinessRuleException(
                    "Invalid photoType. Allowed values: " + ALLOWED_VALUES
            );
        }
    }
}
