package com.MyBooking.event.adapter;

import com.MyBooking.common.port.EventSchedulePort;
import com.MyBooking.event.repository.EventRepository;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

@Component
public class EventSchedulePortAdapter implements EventSchedulePort {

    private final EventRepository eventRepository;

    public EventSchedulePortAdapter(EventRepository eventRepository) {
        this.eventRepository = eventRepository;
    }

    @Override
    public boolean existsByInstallationId(Long installationId) {
        return eventRepository.existsByInstallationId(installationId);
    }

    @Override
    public boolean existsOverlappingEventForInstallation(
            Long installationId,
            LocalDateTime startAt,
            LocalDateTime endAt
    ) {
        return eventRepository.existsOverlappingEventForInstallation(installationId, startAt, endAt);
    }

    @Override
    public boolean hasUpcomingEventExceedingCapacity(Long installationId, LocalDateTime asOf, int maxCapacity) {
        return eventRepository.findByInstallationId(installationId).stream()
                .anyMatch(e -> e.getEndAt() != null && e.getEndAt().isAfter(asOf)
                        && e.getCapacity() != null && e.getCapacity() > maxCapacity);
    }
}
