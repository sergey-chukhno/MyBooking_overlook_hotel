package com.MyBooking.installation.adapter;

import com.MyBooking.common.port.InstallationLookupPort;
import com.MyBooking.installation.domain.Installation;
import com.MyBooking.installation.domain.InstallationType;
import com.MyBooking.installation.repository.InstallationRepository;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Component
public class InstallationLookupPortAdapter implements InstallationLookupPort {

    private final InstallationRepository installationRepository;

    public InstallationLookupPortAdapter(InstallationRepository installationRepository) {
        this.installationRepository = installationRepository;
    }

    @Override
    public Optional<Installation> findById(Long id) {
        return installationRepository.findById(id);
    }

    @Override
    public Optional<Installation> findByIdForUpdate(Long id) {
        return installationRepository.findByIdForUpdate(id);
    }

    @Override
    public Optional<Installation> findByPublicId(UUID publicId) {
        return installationRepository.findByPublicId(publicId);
    }

    @Override
    public List<Installation> findAvailableInstallations(
            LocalDateTime startAt,
            LocalDateTime endAt,
            Integer requiredCapacity,
            InstallationType installationType
    ) {
        return installationRepository.findAvailableInstallations(startAt, endAt, requiredCapacity, installationType);
    }
}
