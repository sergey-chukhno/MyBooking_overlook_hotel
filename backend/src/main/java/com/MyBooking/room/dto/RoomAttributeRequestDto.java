package com.MyBooking.room.dto;

import com.MyBooking.room.domain.RoomAttributeCategory;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;

public class RoomAttributeRequestDto {

    @NotBlank(message = "Attribute code is required")
    @Size(max = 64, message = "Attribute code must not exceed 64 characters")
    @Pattern(regexp = "^[A-Za-z0-9_\\-]+$", message = "Code may only contain letters, digits, underscores, and hyphens")
    private String code;

    @NotBlank(message = "Attribute name is required")
    @Size(max = 120, message = "Attribute name must not exceed 120 characters")
    private String name;

    @NotNull(message = "Attribute category is required")
    private RoomAttributeCategory category;

    @NotNull(message = "Supplement price is required")
    @DecimalMin(value = "0.00", message = "Supplement price must not be negative")
    @Digits(integer = 8, fraction = 2, message = "Supplement price must have at most 8 integer digits and 2 decimals")
    private BigDecimal supplementPrice = BigDecimal.ZERO;

    @NotBlank(message = "Currency is required")
    @Pattern(regexp = "^[A-Za-z]{3}$", message = "Currency must be a 3-letter ISO code")
    private String currency = "EUR";

    @Size(max = 40, message = "Icon key must not exceed 40 characters")
    private String iconKey;

    private Boolean active = Boolean.TRUE;

    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public RoomAttributeCategory getCategory() { return category; }
    public void setCategory(RoomAttributeCategory category) { this.category = category; }

    public BigDecimal getSupplementPrice() { return supplementPrice; }
    public void setSupplementPrice(BigDecimal supplementPrice) { this.supplementPrice = supplementPrice; }

    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }

    public String getIconKey() { return iconKey; }
    public void setIconKey(String iconKey) { this.iconKey = iconKey; }

    public Boolean getActive() { return active; }
    public void setActive(Boolean active) { this.active = active; }
}
