package com.MyBooking.room.dto;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public class VirtualSuiteRequestDto {

    private UUID propertyPublicId;

    @NotBlank(message = "Virtual suite code is required")
    @Size(max = 32, message = "Virtual suite code must not exceed 32 characters")
    @Pattern(regexp = "^[A-Za-z0-9_\\-]+$", message = "Code may only contain letters, digits, underscores, and hyphens")
    private String code;

    @NotBlank(message = "Virtual suite name is required")
    @Size(max = 150, message = "Virtual suite name must not exceed 150 characters")
    private String name;

    @Size(max = 500, message = "Description must not exceed 500 characters")
    private String description;

    @NotNull(message = "Price is required")
    @DecimalMin(value = "0.01", message = "Price must be greater than 0")
    @Digits(integer = 8, fraction = 2, message = "Price must have at most 8 integer digits and 2 decimals")
    private BigDecimal price;

    @NotBlank(message = "Currency is required")
    @Pattern(regexp = "^[A-Za-z]{3}$", message = "Currency must be a 3-letter ISO code")
    private String currency = "EUR";

    @NotNull(message = "Capacity is required")
    @Min(value = 1, message = "Capacity must be at least 1")
    @Max(value = 30, message = "Capacity must not exceed 30")
    private Integer capacity;

    private Boolean active = Boolean.TRUE;

    @NotNull(message = "Component rooms are required")
    @Size(min = 2, max = 10, message = "A virtual suite must combine between 2 and 10 connected rooms")
    private List<UUID> componentRoomPublicIds;

    public UUID getPropertyPublicId() { return propertyPublicId; }
    public void setPropertyPublicId(UUID propertyPublicId) { this.propertyPublicId = propertyPublicId; }

    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }

    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }

    public Integer getCapacity() { return capacity; }
    public void setCapacity(Integer capacity) { this.capacity = capacity; }

    public Boolean getActive() { return active; }
    public void setActive(Boolean active) { this.active = active; }

    public List<UUID> getComponentRoomPublicIds() { return componentRoomPublicIds; }
    public void setComponentRoomPublicIds(List<UUID> componentRoomPublicIds) {
        this.componentRoomPublicIds = componentRoomPublicIds;
    }
}
