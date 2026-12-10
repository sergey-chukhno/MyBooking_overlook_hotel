package com.MyBooking.installation.service;

import com.MyBooking.common.port.EventSchedulePort;
import com.MyBooking.installation.domain.Installation;
import com.MyBooking.installation.domain.InstallationType;
import com.MyBooking.installation.dto.InstallationResponseDto;
import com.MyBooking.installation.repository.InstallationRepository;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.NotFoundException;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class InstallationService {

    private final InstallationRepository installationRepository;
    private final EventSchedulePort eventSchedulePort;

    @Autowired
    public InstallationService(InstallationRepository installationRepository, EventSchedulePort eventSchedulePort) {
        this.installationRepository = installationRepository;
        this.eventSchedulePort = eventSchedulePort;
    }

    // ==================== INSTALLATION MANAGEMENT ====================

    @Transactional
    public Installation createInstallation(String name, String description, InstallationType installationType, 
                                         Integer capacity, BigDecimal hourlyRate, String currency, String equipment) {
        validateInstallationData(name, installationType, capacity, hourlyRate, currency);
        
        if (installationRepository.existsByNameIgnoreCase(name)) {
            throw new BusinessRuleException("Installation with name '" + name + "' already exists.");
        }

        Installation installation = new Installation(name, installationType, capacity, hourlyRate, currency);
        installation.setDescription(description);
        installation.setEquipment(equipment);
        
        return installationRepository.save(installation);
    }

    @Transactional
    public Installation updateInstallation(Long installationId, String name, String description, 
                                         InstallationType installationType, Integer capacity, 
                                         BigDecimal hourlyRate, String currency, String equipment) {
        Installation installation = installationRepository.findByIdForUpdate(installationId)
                .orElseThrow(() -> new NotFoundException("Installation not found with ID: " + installationId));
        validateInstallationData(name, installationType, capacity, hourlyRate, currency);
        
        // Check for name conflicts (excluding current installation)
        if (!installation.getName().equalsIgnoreCase(name) && 
            installationRepository.existsByNameIgnoreCase(name)) {
            throw new BusinessRuleException("Installation with name '" + name + "' already exists.");
        }

        // Prevent shrinking capacity below existing upcoming events on this installation
        if (eventSchedulePort.hasUpcomingEventExceedingCapacity(installationId, LocalDateTime.now(), capacity)) {
            throw new BusinessRuleException("Cannot reduce installation capacity below existing upcoming event capacity");
        }

        installation.setName(name);
        installation.setDescription(description);
        installation.setInstallationType(installationType);
        installation.setCapacity(capacity);
        installation.setHourlyRate(hourlyRate);
        installation.setCurrency(currency);
        installation.setEquipment(equipment);
        
        return installationRepository.save(installation);
    }

    @Transactional
    public void deleteInstallation(Long installationId) {
        Installation installation = installationRepository.findByIdForUpdate(installationId)
                .orElseThrow(() -> new NotFoundException("Installation not found with ID: " + installationId));
        
        // Check if installation has any events (serialized via pessimistic lock on Installation)
        if (eventSchedulePort.existsByInstallationId(installationId)) {
            throw new BusinessRuleException("Cannot delete installation with existing events. Delete events first.");
        }
        
        installationRepository.delete(installation);
    }

    @Transactional(readOnly = true)
    public Installation getInstallationById(Long installationId) {
        return installationRepository.findByIdWithoutEvents(installationId)
                .orElseThrow(() -> new NotFoundException("Installation not found with ID: " + installationId));
    }

    @Transactional(readOnly = true)
    public InstallationResponseDto getInstallationByIdForApi(Long installationId) {
        return installationRepository.findByIdAsProjection(installationId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    @Transactional(readOnly = true)
    public InstallationResponseDto getInstallationByPublicIdForApi(UUID installationPublicId) {
        return installationRepository.findByPublicIdAsProjection(installationPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    @Transactional(readOnly = true)
    public Page<Installation> getAllInstallations(Pageable pageable) {
        return installationRepository.findAllWithoutEvents(pageable);
    }

    @Transactional(readOnly = true)
    public List<InstallationResponseDto> getAllInstallationsForApi() {
        return installationRepository.findAllAsProjection();
    }

    public InstallationResponseDto convertToResponseDto(Installation installation) {
        return InstallationResponseDto.from(installation);
    }

    // ==================== AVAILABILITY & CAPACITY MANAGEMENT ====================

    @Transactional(readOnly = true)
    public boolean isInstallationAvailable(Long installationId, LocalDateTime startDateTime, LocalDateTime endDateTime) {
        if (startDateTime == null || endDateTime == null || !endDateTime.isAfter(startDateTime)) {
            throw new BusinessRuleException("Event end time must be after start time");
        }
        getInstallationById(installationId);
        return !eventSchedulePort.existsOverlappingEventForInstallation(installationId, startDateTime, endDateTime);
    }

    @Transactional(readOnly = true)
    public boolean canAccommodateParticipants(Long installationId, Integer participants) {
        if (participants == null || participants < 1) {
            return false;
        }
        Installation installation = getInstallationById(installationId);
        return installation.getCapacity() >= participants;
    }

    @Transactional(readOnly = true)
    public List<Installation> findAvailableInstallations(LocalDateTime startDateTime, LocalDateTime endDateTime, 
                                                        Integer participants, InstallationType installationType) {
        if (startDateTime == null || endDateTime == null || !endDateTime.isAfter(startDateTime)) {
            throw new BusinessRuleException("Event end time must be after start time");
        }
        int minCapacity = (participants != null && participants > 0) ? participants : 1;
        return installationRepository.findAvailableInstallations(startDateTime, endDateTime, minCapacity, installationType);
    }

    @Transactional(readOnly = true)
    public List<Installation> findAvailableInstallations(LocalDateTime startDateTime, LocalDateTime endDateTime, 
                                                        Integer participants) {
        return findAvailableInstallations(startDateTime, endDateTime, participants, null);
    }

    // ==================== PRICING & COST CALCULATION ====================

    @Transactional(readOnly = true)
    public BigDecimal calculateEventCost(Long installationId, LocalDateTime startDateTime, LocalDateTime endDateTime) {
        Installation installation = getInstallationById(installationId);
        return calculateEventCost(installation, startDateTime, endDateTime);
    }

    @Transactional(readOnly = true)
    public BigDecimal calculateEventCost(Installation installation, LocalDateTime startDateTime, LocalDateTime endDateTime) {
        if (startDateTime == null || endDateTime == null || !endDateTime.isAfter(startDateTime)) {
            throw new BusinessRuleException("Event end time must be after start time");
        }
        long durationMinutes = java.time.Duration.between(startDateTime, endDateTime).toMinutes();
        long durationHours = Math.max(1L, (durationMinutes + 59) / 60);
        
        return installation.getHourlyRate().multiply(BigDecimal.valueOf(durationHours));
    }

    // ==================== SEARCH & FILTERING ====================

    @Transactional(readOnly = true)
    public List<Installation> findInstallationsByType(InstallationType installationType) {
        return installationRepository.findByInstallationType(installationType);
    }

    @Transactional(readOnly = true)
    public Page<Installation> findInstallationsByType(InstallationType installationType, Pageable pageable) {
        return installationRepository.findByInstallationType(installationType, pageable);
    }

    @Transactional(readOnly = true)
    public List<Installation> findInstallationsByCapacityRange(Integer minCapacity, Integer maxCapacity) {
        return installationRepository.findByCapacityBetween(minCapacity, maxCapacity);
    }

    @Transactional(readOnly = true)
    public List<Installation> findInstallationsByPriceRange(BigDecimal minRate, BigDecimal maxRate) {
        return installationRepository.findByHourlyRateBetween(minRate, maxRate);
    }

    @Transactional(readOnly = true)
    public List<Installation> searchInstallationsByName(String name) {
        return installationRepository.findByNameContainingIgnoreCase(name);
    }

    @Transactional(readOnly = true)
    public List<Installation> searchInstallationsByEquipment(String equipment) {
        return installationRepository.findByEquipmentContainingIgnoreCase(equipment);
    }

    @Transactional(readOnly = true)
    public List<Installation> findInstallationsByTypeAndCapacity(InstallationType installationType, Integer capacity) {
        return installationRepository.findByInstallationTypeAndCapacity(installationType, capacity);
    }

    @Transactional(readOnly = true)
    public List<Installation> findInstallationsByTypeAndCapacityRange(InstallationType installationType, 
                                                                     Integer minCapacity, Integer maxCapacity) {
        return installationRepository.findByInstallationTypeAndCapacityBetween(installationType, minCapacity, maxCapacity);
    }

    // ==================== STATISTICS & ANALYTICS ====================

    @Transactional(readOnly = true)
    public long getTotalInstallationsCount() {
        return installationRepository.count();
    }

    @Transactional(readOnly = true)
    public long getInstallationsCountByType(InstallationType installationType) {
        return installationRepository.countByInstallationType(installationType);
    }

    @Transactional(readOnly = true)
    public Map<InstallationType, Long> getInstallationsCountByType() {
        return Map.of(
                InstallationType.SPA_ROOM, installationRepository.countByInstallationType(InstallationType.SPA_ROOM),
                InstallationType.CONFERENCE_ROOM, installationRepository.countByInstallationType(InstallationType.CONFERENCE_ROOM),
                InstallationType.GYM, installationRepository.countByInstallationType(InstallationType.GYM),
                InstallationType.POOL, installationRepository.countByInstallationType(InstallationType.POOL),
                InstallationType.TENNIS_COURT, installationRepository.countByInstallationType(InstallationType.TENNIS_COURT),
                InstallationType.WEDDING_ROOM, installationRepository.countByInstallationType(InstallationType.WEDDING_ROOM)
        );
    }

    @Transactional(readOnly = true)
    public List<Installation> getMostUsedInstallations() {
        return installationRepository.findUsedInstallations();
    }

    @Transactional(readOnly = true)
    public long getUsedInstallationsCount() {
        return installationRepository.countUsedInstallations();
    }

    @Transactional(readOnly = true)
    public List<Installation> getUnusedInstallations() {
        return installationRepository.findUnusedInstallations();
    }

    @Transactional(readOnly = true)
    public List<Installation> getHighCapacityInstallations(Integer minCapacity) {
        return installationRepository.findHighCapacityInstallations(minCapacity);
    }

    @Transactional(readOnly = true)
    public List<Installation> getPremiumInstallations(BigDecimal minRate) {
        return installationRepository.findPremiumInstallations(minRate);
    }

    @Transactional(readOnly = true)
    public List<Object[]> getAverageCapacityByType() {
        return installationRepository.getAverageCapacityByType();
    }

    @Transactional(readOnly = true)
    public List<Object[]> getAverageHourlyRateByType() {
        return installationRepository.getAverageHourlyRateByType();
    }

    @Transactional(readOnly = true)
    public List<Object[]> getCapacityStatisticsByType() {
        return installationRepository.getCapacityStatisticsByType();
    }

    @Transactional(readOnly = true)
    public List<Object[]> getHourlyRateStatisticsByType() {
        return installationRepository.getHourlyRateStatisticsByType();
    }

    // ==================== VALIDATION METHODS ====================

    private void validateInstallationData(String name, InstallationType installationType, 
                                        Integer capacity, BigDecimal hourlyRate, String currency) {
        if (name == null || name.trim().isEmpty()) {
            throw new BusinessRuleException("Installation name is required.");
        }
        
        if (installationType == null) {
            throw new BusinessRuleException("Installation type is required.");
        }
        
        if (capacity == null || capacity < 1 || capacity > 200) {
            throw new BusinessRuleException("Capacity must be between 1 and 200.");
        }
        
        if (hourlyRate == null || hourlyRate.compareTo(new BigDecimal("0.1")) <= 0) {
            throw new BusinessRuleException("Hourly rate must be greater than 0.1.");
        }
        
        if (currency == null || currency.length() != 3) {
            throw new BusinessRuleException("Currency must be exactly 3 characters (e.g., USD, EUR).");
        }
    }

    // ==================== UTILITY METHODS ====================

    @Transactional(readOnly = true)
    public boolean existsByName(String name) {
        return installationRepository.existsByNameIgnoreCase(name);
    }

    @Transactional(readOnly = true)
    public Installation findByName(String name) {
        return installationRepository.findByNameIgnoreCase(name)
                .orElseThrow(() -> new NotFoundException("Installation not found with name: " + name));
    }

    @Transactional(readOnly = true)
    public List<Installation> findInstallationsByCurrency(String currency) {
        return installationRepository.findByCurrency(currency);
    }

    @Transactional(readOnly = true)
    public List<Installation> findInstallationsCreatedAfter(LocalDateTime date) {
        return installationRepository.findByCreatedAtAfter(date);
    }

    @Transactional(readOnly = true)
    public List<Installation> findInstallationsCreatedBetween(LocalDateTime startDate, LocalDateTime endDate) {
        return installationRepository.findByCreatedAtBetween(startDate, endDate);
    }

}

