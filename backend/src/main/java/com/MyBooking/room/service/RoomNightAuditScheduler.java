package com.MyBooking.room.service;

import com.MyBooking.room.domain.Property;
import com.MyBooking.room.repository.PropertyRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * P4-W4-T02: Property-timezone-aware Night Audit scheduler that rolls in-house
 * {@code OC} rooms to {@code OD} once per local business day (default 02:00 local time).
 */
@Component
@ConditionalOnProperty(name = "mybooking.room.night-audit.enabled", havingValue = "true")
public class RoomNightAuditScheduler {

    private static final Logger log = LoggerFactory.getLogger(RoomNightAuditScheduler.class);

    private final PropertyRepository propertyRepository;
    private final RoomService roomService;
    private final int rolloverHour;
    private final Clock clock;
    private final Map<Long, LocalDate> lastRunByProperty = new ConcurrentHashMap<>();

    @org.springframework.beans.factory.annotation.Autowired
    public RoomNightAuditScheduler(
            PropertyRepository propertyRepository,
            RoomService roomService,
            @Value("${mybooking.room.night-audit.hour:2}") int rolloverHour
    ) {
        this(propertyRepository, roomService, rolloverHour, Clock.systemUTC());
    }

    RoomNightAuditScheduler(
            PropertyRepository propertyRepository,
            RoomService roomService,
            int rolloverHour,
            Clock clock
    ) {
        this.propertyRepository = propertyRepository;
        this.roomService = roomService;
        this.rolloverHour = rolloverHour;
        this.clock = clock;
    }

    @Scheduled(cron = "${mybooking.room.night-audit.cron:0 0 * * * *}")
    public void runHourlyStayoverRolloverCheck() {
        List<Property> activeProperties = propertyRepository.findByActiveTrueOrderByIdAsc();
        for (Property property : activeProperties) {
            ZoneId zone = resolveZone(property.getTimezone());
            ZonedDateTime localNow = ZonedDateTime.now(clock.withZone(zone));
            if (localNow.getHour() != rolloverHour) {
                continue;
            }
            LocalDate businessDate = localNow.toLocalDate();
            if (businessDate.equals(lastRunByProperty.get(property.getId()))) {
                continue;
            }
            try {
                int count = roomService.runStayoverDirtyRolloverForProperty(
                    property.getId(),
                    "Night Audit daily stayover rollover"
                );
                lastRunByProperty.put(property.getId(), businessDate);
                log.info("Night Audit stayover rollover complete for property={} ({}) date={} transitioned={}",
                    property.getCode(), zone, businessDate, count);
            } catch (Exception ex) {
                log.error("Night Audit stayover rollover failed for property={}: {}",
                    property.getCode(), ex.getMessage(), ex);
            }
        }
    }

    private ZoneId resolveZone(String timezone) {
        if (timezone == null || timezone.isBlank()) {
            return ZoneId.of("UTC");
        }
        try {
            return ZoneId.of(timezone.trim());
        } catch (DateTimeException ex) {
            log.warn("Invalid property timezone '{}', falling back to UTC", timezone);
            return ZoneId.of("UTC");
        }
    }
}
