package com.MyBooking.room.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * P4-W4-T04 (V20): Atomic gallery reorder payload accepting all UUIDv7 photo IDs in desired 1..N order.
 */
public class RoomPhotoReorderRequestDto {

    @NotEmpty(message = "Ordered photo ID list must not be empty")
    @Size(max = 50, message = "At most 50 photos can be reordered at once")
    private List<@NotNull(message = "Photo publicId must not be null") UUID> orderedPhotoPublicIds;

    public List<UUID> getOrderedPhotoPublicIds() { return orderedPhotoPublicIds; }
    public void setOrderedPhotoPublicIds(List<UUID> orderedPhotoPublicIds) {
        this.orderedPhotoPublicIds = orderedPhotoPublicIds;
    }
}
