package com.MyBooking.common.port;

import java.time.LocalDateTime;

/**
 * Cross-module port owned by the {@code event} bounded context.
 * Decouples {@code installation} from {@code EventRepository} and {@code Event} entities.
 */
public interface EventSchedulePort {

    boolean existsByInstallationId(Long installationId);

    boolean existsOverlappingEventForInstallation(Long installationId, LocalDateTime startAt, LocalDateTime endAt);

    boolean hasUpcomingEventExceedingCapacity(Long installationId, LocalDateTime asOf, int maxCapacity);
}
