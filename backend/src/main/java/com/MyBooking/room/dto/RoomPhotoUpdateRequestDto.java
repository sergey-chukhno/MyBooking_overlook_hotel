package com.MyBooking.room.dto;

import jakarta.validation.constraints.Size;

/**
 * P4-W4-T04 (V20): Narrow request DTO for updating a room photo's metadata, primary flag, or active status.
 */
public class RoomPhotoUpdateRequestDto {

    @Size(max = 500, message = "Photo URL must not exceed 500 characters")
    private String photoUrl;

    @Size(max = 200, message = "Caption must not exceed 200 characters")
    private String caption;

    @Size(max = 50, message = "Photo type must not exceed 50 characters")
    private String photoType;

    private Boolean isPrimary;

    private Boolean isActive;

    public String getPhotoUrl() { return photoUrl; }
    public void setPhotoUrl(String photoUrl) { this.photoUrl = photoUrl; }

    public String getCaption() { return caption; }
    public void setCaption(String caption) { this.caption = caption; }

    public String getPhotoType() { return photoType; }
    public void setPhotoType(String photoType) { this.photoType = photoType; }

    public Boolean getIsPrimary() { return isPrimary; }
    public void setIsPrimary(Boolean isPrimary) { this.isPrimary = isPrimary; }

    public Boolean getIsActive() { return isActive; }
    public void setIsActive(Boolean isActive) { this.isActive = isActive; }
}
