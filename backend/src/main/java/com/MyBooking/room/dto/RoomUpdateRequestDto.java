package com.MyBooking.room.dto;

import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.RoomType;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * IDP-T08 (OWASP API3:2023 / Discrepancy D-05):
 * Narrow admin room update DTO replacing raw {@code @RequestBody Room}.
 * Excludes server-owned fields ({@code id}, {@code publicId}, {@code version},
 * {@code createdAt}, {@code updatedAt}).
 */
public class RoomUpdateRequestDto {

    @NotBlank(message = "Room number is required")
    @Size(min = 1, max = 20, message = "Room number must be between 1 and 20 characters")
    private String number;

    @NotNull(message = "Room type is required")
    private RoomType roomType;

    @NotNull(message = "Capacity is required")
    @Min(value = 1, message = "Capacity must be at least 1")
    @Max(value = 10, message = "Capacity must not exceed 10")
    private Integer capacity;

    @NotNull(message = "Price is required")
    @DecimalMin(value = "0.01", message = "Price must be greater than 0")
    private BigDecimal price;

    @NotBlank(message = "Currency is required")
    @Size(min = 3, max = 3, message = "Currency must be exactly 3 characters")
    private String currency;

    @Size(max = 500, message = "Description must not exceed 500 characters")
    private String description;

    @NotNull(message = "Status is required")
    private RoomStatus status;

    @Size(max = 64, message = "Building must not exceed 64 characters")
    private String building;

    @Size(max = 64, message = "Wing must not exceed 64 characters")
    private String wing;

    @Min(value = -5, message = "Floor must be at least -5")
    @Max(value = 200, message = "Floor must not exceed 200")
    private Integer floor;

    @DecimalMin(value = "0.01", message = "Room area must be greater than 0")
    @DecimalMax(value = "9999.99", message = "Room area must not exceed 9999.99")
    @Digits(integer = 4, fraction = 2, message = "Room area must have at most 4 integer digits and 2 decimal places")
    private BigDecimal areaSqm;

    @Size(max = 100, message = "Bed configuration must not exceed 100 characters")
    private String bedConfiguration;

    @JsonIgnore
    private boolean buildingProvided;
    @JsonIgnore
    private boolean wingProvided;
    @JsonIgnore
    private boolean floorProvided;
    @JsonIgnore
    private boolean areaSqmProvided;
    @JsonIgnore
    private boolean bedConfigurationProvided;

    public RoomUpdateRequestDto() {}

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

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public RoomStatus getStatus() { return status; }
    public void setStatus(RoomStatus status) { this.status = status; }

    public String getBuilding() { return building; }
    public void setBuilding(String building) {
        this.building = building;
        this.buildingProvided = true;
    }
    @JsonIgnore
    public boolean isBuildingProvided() { return buildingProvided; }

    public String getWing() { return wing; }
    public void setWing(String wing) {
        this.wing = wing;
        this.wingProvided = true;
    }
    @JsonIgnore
    public boolean isWingProvided() { return wingProvided; }

    public Integer getFloor() { return floor; }
    public void setFloor(Integer floor) {
        this.floor = floor;
        this.floorProvided = true;
    }
    @JsonIgnore
    public boolean isFloorProvided() { return floorProvided; }

    public BigDecimal getAreaSqm() { return areaSqm; }
    public void setAreaSqm(BigDecimal areaSqm) {
        this.areaSqm = areaSqm;
        this.areaSqmProvided = true;
    }
    @JsonIgnore
    public boolean isAreaSqmProvided() { return areaSqmProvided; }

    public String getBedConfiguration() { return bedConfiguration; }
    public void setBedConfiguration(String bedConfiguration) {
        this.bedConfiguration = bedConfiguration;
        this.bedConfigurationProvided = true;
    }
    @JsonIgnore
    public boolean isBedConfigurationProvided() { return bedConfigurationProvided; }
}
