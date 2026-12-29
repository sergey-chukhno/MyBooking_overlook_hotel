package com.MyBooking.room.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public class RoomAttributesReplaceRequestDto {

    @NotNull(message = "attributeCodes list is required")
    @Size(max = 50, message = "Cannot assign more than 50 attributes to a room")
    private List<String> attributeCodes;

    public List<String> getAttributeCodes() { return attributeCodes; }
    public void setAttributeCodes(List<String> attributeCodes) { this.attributeCodes = attributeCodes; }
}
