package com.MyBooking.room.dto;

import com.MyBooking.room.domain.RoomPhoto;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * IDP-T08 (ADR-0021): Narrow RoomPhoto DTO exposing UUIDv7 {@code publicId} and {@code roomPublicId}.
 */
public class RoomPhotoDto {

    private UUID publicId;
    private UUID roomPublicId;
    private String photoUrl;
    private String caption;
    private Integer displayOrder;
    private Boolean isPrimary;
    private Boolean isActive;
    private String photoType;
    private Long fileSize;
    private String fileName;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public RoomPhotoDto() {}

    public static RoomPhotoDto from(RoomPhoto photo) {
        return from(photo, photo.getRoom() != null ? photo.getRoom().getPublicId() : null);
    }

    public static RoomPhotoDto from(RoomPhoto photo, UUID roomPublicId) {
        RoomPhotoDto dto = new RoomPhotoDto();
        dto.setPublicId(photo.getPublicId());
        dto.setRoomPublicId(roomPublicId);
        dto.setPhotoUrl(photo.getPhotoUrl());
        dto.setCaption(photo.getCaption());
        dto.setDisplayOrder(photo.getDisplayOrder());
        dto.setIsPrimary(photo.getIsPrimary());
        dto.setIsActive(photo.getIsActive());
        dto.setPhotoType(photo.getPhotoType());
        dto.setFileSize(photo.getFileSize());
        dto.setFileName(photo.getFileName());
        dto.setCreatedAt(photo.getCreatedAt());
        dto.setUpdatedAt(photo.getUpdatedAt());
        return dto;
    }

    public UUID getPublicId() { return publicId; }
    public void setPublicId(UUID publicId) { this.publicId = publicId; }

    public UUID getRoomPublicId() { return roomPublicId; }
    public void setRoomPublicId(UUID roomPublicId) { this.roomPublicId = roomPublicId; }

    public String getPhotoUrl() { return photoUrl; }
    public void setPhotoUrl(String photoUrl) { this.photoUrl = photoUrl; }

    public String getCaption() { return caption; }
    public void setCaption(String caption) { this.caption = caption; }

    public Integer getDisplayOrder() { return displayOrder; }
    public void setDisplayOrder(Integer displayOrder) { this.displayOrder = displayOrder; }

    public Boolean getIsPrimary() { return isPrimary; }
    public void setIsPrimary(Boolean isPrimary) { this.isPrimary = isPrimary; }

    public Boolean getIsActive() { return isActive; }
    public void setIsActive(Boolean isActive) { this.isActive = isActive; }

    public String getPhotoType() { return photoType; }
    public void setPhotoType(String photoType) { this.photoType = photoType; }

    public Long getFileSize() { return fileSize; }
    public void setFileSize(Long fileSize) { this.fileSize = fileSize; }

    public String getFileName() { return fileName; }
    public void setFileName(String fileName) { this.fileName = fileName; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
