package com.MyBooking.room.dto;

import com.MyBooking.room.domain.Property;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.RoomType;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * IDP-T08 / P4-W4-T01 (ADR-0021 / Discrepancy D-05):
 * Narrow room response DTO exposing RFC 9562 UUIDv7 {@code publicId} and {@code propertyPublicId}
 * along with physical hierarchy and suite specification fields.
 * Internal {@code BIGINT id}, {@code propertyId}, and optimistic-locking {@code version} are excluded.
 */
public class RoomResponseDto {

    private UUID publicId;
    private UUID propertyPublicId;
    private String propertyCode;
    private String propertyName;
    private String number;
    private RoomType roomType;
    private Integer capacity;
    private BigDecimal price;
    private String currency;
    private RoomStatus status;
    private String description;
    private String equipment;
    private String building;
    private String wing;
    private Integer floor;
    private BigDecimal areaSqm;
    private String bedConfiguration;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public RoomResponseDto() {}

    public RoomResponseDto(
            UUID publicId,
            String number,
            RoomType roomType,
            Integer capacity,
            BigDecimal price,
            String currency,
            RoomStatus status,
            String description,
            String equipment,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {
        this.publicId = publicId;
        this.number = number;
        this.roomType = roomType;
        this.capacity = capacity;
        this.price = price;
        this.currency = currency;
        this.status = status;
        this.description = description;
        this.equipment = equipment;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    public static RoomResponseDto from(Room room) {
        return from(room, null);
    }

    public static RoomResponseDto from(Room room, Property property) {
        RoomResponseDto dto = new RoomResponseDto(
            room.getPublicId(),
            room.getNumber(),
            room.getRoomType(),
            room.getCapacity(),
            room.getPrice(),
            room.getCurrency(),
            room.getStatus(),
            room.getDescription(),
            room.getEquipment(),
            room.getCreatedAt(),
            room.getUpdatedAt()
        );
        if (property != null) {
            dto.setPropertyPublicId(property.getPublicId());
            dto.setPropertyCode(property.getCode());
            dto.setPropertyName(property.getName());
        }
        dto.setBuilding(room.getBuilding());
        dto.setWing(room.getWing());
        dto.setFloor(room.getFloor());
        dto.setAreaSqm(room.getAreaSqm());
        dto.setBedConfiguration(room.getBedConfiguration());
        return dto;
    }

    public UUID getPublicId() { return publicId; }
    public void setPublicId(UUID publicId) { this.publicId = publicId; }

    public UUID getPropertyPublicId() { return propertyPublicId; }
    public void setPropertyPublicId(UUID propertyPublicId) { this.propertyPublicId = propertyPublicId; }

    public String getPropertyCode() { return propertyCode; }
    public void setPropertyCode(String propertyCode) { this.propertyCode = propertyCode; }

    public String getPropertyName() { return propertyName; }
    public void setPropertyName(String propertyName) { this.propertyName = propertyName; }

    public String getNumber() { return number; }
    public void setNumber(String number) { this.number = number; }

    public RoomType getRoomType() { return roomType; }
    public void setRoomType(RoomType roomType) { this.roomType = roomType; }

    public Integer getCapacity() { return capacity; }
    public void setCapacity(Integer capacity) { this.capacity = capacity; }

    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }

    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }

    public RoomStatus getStatus() { return status; }
    public void setStatus(RoomStatus status) { this.status = status; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getEquipment() { return equipment; }
    public void setEquipment(String equipment) { this.equipment = equipment; }

    public String getBuilding() { return building; }
    public void setBuilding(String building) { this.building = building; }

    public String getWing() { return wing; }
    public void setWing(String wing) { this.wing = wing; }

    public Integer getFloor() { return floor; }
    public void setFloor(Integer floor) { this.floor = floor; }

    public BigDecimal getAreaSqm() { return areaSqm; }
    public void setAreaSqm(BigDecimal areaSqm) { this.areaSqm = areaSqm; }

    public String getBedConfiguration() { return bedConfiguration; }
    public void setBedConfiguration(String bedConfiguration) { this.bedConfiguration = bedConfiguration; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
