package com.MyBooking.room.service;

import com.MyBooking.room.domain.Property;
import com.MyBooking.room.repository.PropertyRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * P4-W4-T02: Unit tests for timezone-aware Night Audit stayover rollover scheduler.
 */
@ExtendWith(MockitoExtension.class)
class RoomNightAuditSchedulerTest {

    @Mock private PropertyRepository propertyRepository;
    @Mock private RoomService roomService;

    @Test
    @DisplayName("Runs rollover only for properties at local rollover hour and skips other timezones")
    void runHourlyCheck_ShouldSelectOnlyMatchingTimezone() {
        Property paris = new Property("OVLK-PAR", "Paris", "Overlook", "Europe/Paris", "EUR", "1 Rue", "FR");
        paris.setId(1L);
        Property nyc = new Property("OVLK-NYC", "NYC", "Overlook", "America/New_York", "USD", "5th Ave", "US");
        nyc.setId(2L);

        // 2026-12-29T01:15:00Z -> Europe/Paris is 02:15 CET (MATCH), America/New_York is 20:15 EST (SKIP)
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-29T01:15:00Z"), ZoneOffset.UTC);
        when(propertyRepository.findByActiveTrueOrderByIdAsc()).thenReturn(List.of(paris, nyc));
        when(roomService.runStayoverDirtyRolloverForProperty(eq(1L), anyString())).thenReturn(3);

        RoomNightAuditScheduler scheduler = new RoomNightAuditScheduler(propertyRepository, roomService, 2, fixedClock);
        scheduler.runHourlyStayoverRolloverCheck();

        verify(roomService, times(1)).runStayoverDirtyRolloverForProperty(eq(1L), anyString());
        verify(roomService, times(0)).runStayoverDirtyRolloverForProperty(eq(2L), anyString());
    }

    @Test
    @DisplayName("Deduplicates rollover within the same property local business date")
    void runHourlyCheck_ShouldDeduplicateSameBusinessDate() {
        Property paris = new Property("OVLK-PAR", "Paris", "Overlook", "Europe/Paris", "EUR", "1 Rue", "FR");
        paris.setId(1L);

        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-29T01:05:00Z"), ZoneOffset.UTC);
        when(propertyRepository.findByActiveTrueOrderByIdAsc()).thenReturn(List.of(paris));
        when(roomService.runStayoverDirtyRolloverForProperty(eq(1L), anyString())).thenReturn(2);

        RoomNightAuditScheduler scheduler = new RoomNightAuditScheduler(propertyRepository, roomService, 2, fixedClock);
        scheduler.runHourlyStayoverRolloverCheck();
        scheduler.runHourlyStayoverRolloverCheck();

        verify(roomService, times(1)).runStayoverDirtyRolloverForProperty(eq(1L), anyString());
    }

    @Test
    @DisplayName("Invalid timezone falls back cleanly to UTC without skipping rollover")
    void runHourlyCheck_InvalidTimezoneShouldFallbackToUtc() {
        Property brokenTz = new Property("OVLK-BAD", "Broken", "Overlook", "Invalid/Zone", "EUR", "Addr", "FR");
        brokenTz.setId(9L);

        // 02:10 UTC matches rollover hour 2 after UTC fallback
        Clock matchingUtc = Clock.fixed(Instant.parse("2026-12-29T02:10:00Z"), ZoneOffset.UTC);
        when(propertyRepository.findByActiveTrueOrderByIdAsc()).thenReturn(List.of(brokenTz));
        when(roomService.runStayoverDirtyRolloverForProperty(eq(9L), anyString())).thenReturn(1);

        RoomNightAuditScheduler scheduler = new RoomNightAuditScheduler(propertyRepository, roomService, 2, matchingUtc);
        scheduler.runHourlyStayoverRolloverCheck();
        verify(roomService, times(1)).runStayoverDirtyRolloverForProperty(eq(9L), anyString());

        // Non-matching hour does nothing
        Clock nonMatchingUtc = Clock.fixed(Instant.parse("2026-12-29T05:10:00Z"), ZoneOffset.UTC);
        RoomNightAuditScheduler skipped = new RoomNightAuditScheduler(propertyRepository, roomService, 2, nonMatchingUtc);
        skipped.runHourlyStayoverRolloverCheck();
        verify(roomService, times(1)).runStayoverDirtyRolloverForProperty(eq(9L), anyString());
    }

    @Test
    @DisplayName("Empty active property list performs no rollover calls")
    void runHourlyCheck_NoProperties_ShouldDoNothing() {
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-29T01:00:00Z"), ZoneOffset.UTC);
        when(propertyRepository.findByActiveTrueOrderByIdAsc()).thenReturn(List.of());

        RoomNightAuditScheduler scheduler = new RoomNightAuditScheduler(propertyRepository, roomService, 2, fixedClock);
        scheduler.runHourlyStayoverRolloverCheck();

        verifyNoInteractions(roomService);
    }
}
