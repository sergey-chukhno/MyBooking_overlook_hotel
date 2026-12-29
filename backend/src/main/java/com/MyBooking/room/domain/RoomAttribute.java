package com.MyBooking.room.domain;

import com.MyBooking.common.domain.PublicIdEntityListener;
import com.MyBooking.common.domain.PublicIdentifiable;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * P4-W4-T03 (V19): Tier A Attribute-Based Selling (ABS) feature definition.
 */
@Entity
@Table(
    name = "room_attribute",
    schema = "room",
    uniqueConstraints = @UniqueConstraint(name = "uq_room_attribute_code", columnNames = {"code"})
)
@EntityListeners(PublicIdEntityListener.class)
public class RoomAttribute implements PublicIdentifiable {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "public_id", columnDefinition = "uuid", nullable = false, unique = true, updatable = false)
    private UUID publicId;

    @NotBlank(message = "Attribute code is required")
    @Size(max = 64, message = "Attribute code must not exceed 64 characters")
    @Column(name = "code", nullable = false, length = 64)
    private String code;

    @NotBlank(message = "Attribute name is required")
    @Size(max = 120, message = "Attribute name must not exceed 120 characters")
    @Column(name = "name", nullable = false, length = 120)
    private String name;

    @NotNull(message = "Attribute category is required")
    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, length = 32)
    private RoomAttributeCategory category;

    @NotNull(message = "Supplement price is required")
    @DecimalMin(value = "0.00", message = "Supplement price must not be negative")
    @Digits(integer = 8, fraction = 2)
    @Column(name = "supplement_price", nullable = false, precision = 10, scale = 2)
    private BigDecimal supplementPrice = BigDecimal.ZERO;

    @NotBlank(message = "Currency is required")
    @Size(min = 3, max = 3, message = "Currency must be exactly 3 characters")
    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "EUR";

    @Size(max = 40, message = "Icon key must not exceed 40 characters")
    @Column(name = "icon_key", length = 40)
    private String iconKey;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    public RoomAttribute() {}

    public RoomAttribute(
            String code,
            String name,
            RoomAttributeCategory category,
            BigDecimal supplementPrice,
            String currency,
            String iconKey,
            boolean active
    ) {
        this.code = code;
        this.name = name;
        this.category = category;
        this.supplementPrice = supplementPrice != null ? supplementPrice : BigDecimal.ZERO;
        this.currency = currency != null ? currency : "EUR";
        this.iconKey = iconKey;
        this.active = active;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    @Override
    public UUID getPublicId() { return publicId; }

    @Override
    public void setPublicId(UUID publicId) { this.publicId = publicId; }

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

    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
