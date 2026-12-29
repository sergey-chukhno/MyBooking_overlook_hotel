package com.MyBooking.room.dto;

import com.MyBooking.room.domain.OperationalRoomStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * P4-W4-T02: Request DTO for role-guarded 7-state operational room status transitions.
 */
public class OperationalStatusTransitionRequestDto {

    @NotNull(message = "New operational status is required")
    private OperationalRoomStatus newOperationalStatus;

    @Size(max = 160, message = "Reason must not exceed 160 characters")
    private String reason;

    @Size(max = 500, message = "Notes must not exceed 500 characters")
    private String notes;

    public OperationalStatusTransitionRequestDto() {}

    public OperationalStatusTransitionRequestDto(OperationalRoomStatus newOperationalStatus, String reason, String notes) {
        this.newOperationalStatus = newOperationalStatus;
        this.reason = reason;
        this.notes = notes;
    }

    public OperationalRoomStatus getNewOperationalStatus() { return newOperationalStatus; }
    public void setNewOperationalStatus(OperationalRoomStatus newOperationalStatus) { this.newOperationalStatus = newOperationalStatus; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
}
