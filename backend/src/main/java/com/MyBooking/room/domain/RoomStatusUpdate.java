package com.MyBooking.room.domain;

import com.MyBooking.auth.domain.User;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import org.hibernate.annotations.CreationTimestamp;
import java.time.LocalDateTime;

@Entity
@Table(name = "room_status_update", schema = "room")
public class RoomStatusUpdate {
    
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    
    @NotNull(message = "Room is required")
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "room_id", nullable = false)
    private Room room;

    @NotNull(message = "Property ID is required")
    @Column(name = "property_id", nullable = false)
    private Long propertyId = 1L;
    
    @NotNull(message = "Previous status is required")
    @Enumerated(EnumType.STRING)
    @Column(name = "previous_status", nullable = false, length = 32)
    private RoomStatus previousStatus;
    
    @NotNull(message = "New status is required")
    @Enumerated(EnumType.STRING)
    @Column(name = "new_status", nullable = false, length = 32)
    private RoomStatus newStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "previous_operational_status", length = 8)
    private OperationalRoomStatus previousOperationalStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "new_operational_status", length = 8)
    private OperationalRoomStatus newOperationalStatus;
    
    @NotNull(message = "Updated by user is required")
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by_user_id", nullable = false, foreignKey = @ForeignKey(ConstraintMode.NO_CONSTRAINT))
    private User updatedBy;
    
    @Size(max = 500, message = "Notes must not exceed 500 characters")
    @Column(name = "notes", length = 500)
    private String notes;
    
    @CreationTimestamp
    @Column(name = "updated_at", nullable = false, updatable = false)
    private LocalDateTime updatedAt;
    
    @Size(max = 160, message = "Update reason must not exceed 160 characters")
    @Column(name = "update_reason", length = 160)
    private String updateReason;
    
    @Column(name = "is_automatic", nullable = false)
    private Boolean isAutomatic = false;
    
    // Constructors
    public RoomStatusUpdate() {}
    
    public RoomStatusUpdate(Room room, RoomStatus previousStatus, RoomStatus newStatus, User updatedBy, String notes) {
        this.room = room;
        this.propertyId = room != null && room.getPropertyId() != null ? room.getPropertyId() : 1L;
        this.previousStatus = previousStatus;
        this.newStatus = newStatus;
        this.previousOperationalStatus = OperationalRoomStatus.fromCoarseDefault(previousStatus);
        this.newOperationalStatus = OperationalRoomStatus.fromCoarseDefault(newStatus);
        this.updatedBy = updatedBy;
        this.notes = notes;
    }
    
    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    
    public Room getRoom() { return room; }
    public void setRoom(Room room) { this.room = room; }

    public Long getPropertyId() { return propertyId; }
    public void setPropertyId(Long propertyId) { this.propertyId = propertyId != null ? propertyId : 1L; }
    
    public RoomStatus getPreviousStatus() { return previousStatus; }
    public void setPreviousStatus(RoomStatus previousStatus) { this.previousStatus = previousStatus; }
    
    public RoomStatus getNewStatus() { return newStatus; }
    public void setNewStatus(RoomStatus newStatus) { this.newStatus = newStatus; }

    public OperationalRoomStatus getPreviousOperationalStatus() { return previousOperationalStatus; }
    public void setPreviousOperationalStatus(OperationalRoomStatus previousOperationalStatus) { this.previousOperationalStatus = previousOperationalStatus; }

    public OperationalRoomStatus getNewOperationalStatus() { return newOperationalStatus; }
    public void setNewOperationalStatus(OperationalRoomStatus newOperationalStatus) { this.newOperationalStatus = newOperationalStatus; }
    
    public User getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(User updatedBy) { this.updatedBy = updatedBy; }
    
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
    
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
    
    public String getUpdateReason() { return updateReason; }
    public void setUpdateReason(String updateReason) { this.updateReason = updateReason; }
    
    public Boolean getIsAutomatic() { return isAutomatic; }
    public void setIsAutomatic(Boolean isAutomatic) { this.isAutomatic = isAutomatic; }
    
    // Business methods
    public boolean isStatusChange() {
        if (previousOperationalStatus != null && newOperationalStatus != null) {
            return previousOperationalStatus != newOperationalStatus;
        }
        return !previousStatus.equals(newStatus);
    }
    
    public boolean isAutomaticUpdate() {
        return Boolean.TRUE.equals(isAutomatic);
    }
    
    public boolean isManualUpdate() {
        return Boolean.FALSE.equals(isAutomatic);
    }
}
