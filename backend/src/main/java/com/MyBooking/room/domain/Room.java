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

@Entity
@Table(
    name = "room",
    schema = "room",
    uniqueConstraints = @UniqueConstraint(name = "uq_room_property_number", columnNames = {"property_id", "number"})
)
@EntityListeners(PublicIdEntityListener.class)
public class Room implements PublicIdentifiable {
    
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "property_id", nullable = false)
    private Long propertyId = 1L;


    @Column(name = "public_id", columnDefinition = "uuid", nullable = false, unique = true, updatable = false)
    private UUID publicId;
    
    @NotBlank(message = "Room number is required")
    @Size(max = 20, message = "Room number must not exceed 20 characters")
    @Column(name = "number", nullable = false, length = 20)
    private String number;
    
    @NotNull(message = "Room type is required")
    @Enumerated(EnumType.STRING)
    @Column(name = "room_type", nullable = false, length = 32)
    private RoomType roomType;
    
    @NotNull(message = "Capacity is required")
    @Min(value = 1, message = "Capacity must be at least 1")
    @Max(value = 10, message = "Capacity must not exceed 10")
    @Column(name = "capacity", nullable = false)
    private Integer capacity;
    
    @NotNull(message = "Price is required")
    @DecimalMin(value = "0.1", inclusive = false, message = "Price must be greater than 0")
    @Column(name = "price", nullable = false, precision = 12, scale = 2)
    private BigDecimal price;
    
    @NotBlank(message = "Currency is required")
    @Size(min = 3, max = 3, message = "Currency must be exactly 3 characters")
    @Column(name = "currency", nullable = false, length = 3)
    private String currency;
    
    @NotNull(message = "Status is required")
    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 16)
    private RoomStatus status;

    @NotNull(message = "Operational status is required")
    @Enumerated(EnumType.STRING)
    @Column(name = "operational_status", nullable = false, length = 8)
    private OperationalRoomStatus operationalStatus = OperationalRoomStatus.INS;
    
    @Size(max = 500, message = "Description must not exceed 500 characters")
    @Column(name = "description", length = 500)
    private String description;
    
    @Size(max = 255, message = "Equipment must not exceed 255 characters")
    @Column(name = "equipment", length = 255)
    private String equipment;

    @Size(max = 64, message = "Building must not exceed 64 characters")
    @Column(name = "building", length = 64)
    private String building;

    @Size(max = 64, message = "Wing must not exceed 64 characters")
    @Column(name = "wing", length = 64)
    private String wing;

    @Min(value = -5, message = "Floor must be at least -5")
    @Max(value = 200, message = "Floor must not exceed 200")
    @Column(name = "floor")
    private Integer floor;

    @DecimalMin(value = "0.01", message = "Room area must be greater than 0")
    @DecimalMax(value = "9999.99", message = "Room area must not exceed 9999.99")
    @Digits(integer = 4, fraction = 2, message = "Room area must have at most 4 integer digits and 2 decimal places")
    @Column(name = "area_sqm", precision = 6, scale = 2)
    private BigDecimal areaSqm;

    @Size(max = 100, message = "Bed configuration must not exceed 100 characters")
    @Column(name = "bed_configuration", length = 100)
    private String bedConfiguration;
    
    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
    
    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Version
    @Column(name = "version")
    private Long version;
    
    // Constructors
    public Room() {}
    
    public Room(String number, RoomType roomType, Integer capacity, BigDecimal price, 
                String currency, RoomStatus status) {
        this.number = number;
        this.roomType = roomType;
        this.capacity = capacity;
        this.price = price;
        this.currency = currency;
        this.status = status;
        this.operationalStatus = OperationalRoomStatus.fromCoarseDefault(status);
    }
    
    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    @Override
    public UUID getPublicId() { return publicId; }

    @Override
    public void setPublicId(UUID publicId) { this.publicId = publicId; }
    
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
    public void setStatus(RoomStatus status) {
        this.status = status;
        if (status != null && (this.operationalStatus == null || this.operationalStatus.toCoarseStatus() != status)) {
            this.operationalStatus = OperationalRoomStatus.fromCoarseDefault(status);
        }
    }

    public OperationalRoomStatus getOperationalStatus() { return operationalStatus; }
    public void setOperationalStatus(OperationalRoomStatus operationalStatus) {
        this.operationalStatus = operationalStatus != null ? operationalStatus : OperationalRoomStatus.INS;
    }

    /**
     * Atomically updates both fine-grained operational status and projected coarse {@link RoomStatus}.
     */
    public void applyOperationalStatus(OperationalRoomStatus next) {
        OperationalRoomStatus resolved = next != null ? next : OperationalRoomStatus.INS;
        this.operationalStatus = resolved;
        this.status = resolved.toCoarseStatus();
    }
    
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
    
    // Utility methods
    public boolean isAvailable() {
        return status == RoomStatus.AVAILABLE;
    }
    
    public boolean isOccupied() {
        return status == RoomStatus.OCCUPIED;
    }
    
    public boolean isOutOfService() {
        return status == RoomStatus.OUT_OF_SERVICE;
    }
    
    public String getFormattedPrice() {
        return currency + " " + price;
    }

    public Long getPropertyId() { return propertyId; }
    public void setPropertyId(Long propertyId) { this.propertyId = propertyId != null ? propertyId : 1L; }
}
