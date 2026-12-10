package com.MyBooking.common.port;

import com.MyBooking.installation.domain.Installation;
import com.MyBooking.installation.domain.InstallationType;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Cross-module port owned by the {@code installation} bounded context.
 * Provides installation lookup, locking, and availability queries to {@code event}.
 */
public interface InstallationLookupPort {

    Optional<Installation> findById(Long id);

    Optional<Installation> findByIdForUpdate(Long id);

    Optional<Installation> findByPublicId(UUID publicId);

    List<Installation> findAvailableInstallations(
            LocalDateTime startAt,
            LocalDateTime endAt,
            Integer requiredCapacity,
            InstallationType installationType
    );
}
