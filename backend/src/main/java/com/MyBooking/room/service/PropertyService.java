package com.MyBooking.room.service;

import com.MyBooking.auth.domain.User;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.port.EmployeeAssignmentPort;
import com.MyBooking.common.port.UserIdentityPort;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.room.domain.Property;
import com.MyBooking.room.dto.PropertyRequestDto;
import com.MyBooking.room.dto.PropertyResponseDto;
import com.MyBooking.room.repository.PropertyRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@Transactional
public class PropertyService {

    private final PropertyRepository propertyRepository;
    private final UserIdentityPort userIdentityPort;
    private final EmployeeAssignmentPort employeeAssignmentPort;

    public PropertyService(
            PropertyRepository propertyRepository,
            UserIdentityPort userIdentityPort,
            EmployeeAssignmentPort employeeAssignmentPort
    ) {
        this.propertyRepository = propertyRepository;
        this.userIdentityPort = userIdentityPort;
        this.employeeAssignmentPort = employeeAssignmentPort;
    }

    @Transactional(readOnly = true)
    public List<PropertyResponseDto> getActiveProperties() {
        return propertyRepository.findByActiveTrueOrderByIdAsc()
                .stream()
                .map(PropertyResponseDto::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<PropertyResponseDto> getActivePropertiesByIds(Collection<Long> propertyIds) {
        if (propertyIds == null || propertyIds.isEmpty()) {
            return List.of();
        }
        return propertyRepository.findByIdInAndActiveTrueOrderByIdAsc(propertyIds)
                .stream()
                .map(PropertyResponseDto::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<PropertyResponseDto> getAllProperties() {
        return propertyRepository.findAll()
                .stream()
                .map(PropertyResponseDto::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public PropertyResponseDto getPropertyByPublicId(UUID publicId) {
        Property property = propertyRepository.findByPublicId(publicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return PropertyResponseDto.from(property);
    }

    public PropertyResponseDto createProperty(PropertyRequestDto request) {
        String normalizedCode = request.code().trim().toUpperCase(Locale.ROOT);
        if (propertyRepository.existsByCodeIgnoreCase(normalizedCode)) {
            throw new BusinessRuleException("Property code already exists: " + normalizedCode);
        }

        Property property = new Property(
                normalizedCode,
                request.name().trim(),
                request.brand() != null && !request.brand().isBlank() ? request.brand().trim() : "Overlook Collection",
                request.timezone() != null && !request.timezone().isBlank() ? request.timezone().trim() : "Europe/Paris",
                request.currency() != null && !request.currency().isBlank() ? request.currency().trim().toUpperCase(Locale.ROOT) : "EUR",
                request.address().trim(),
                request.countryCode() != null && !request.countryCode().isBlank() ? request.countryCode().trim().toUpperCase(Locale.ROOT) : "FR"
        );
        if (request.active() != null) {
            property.setActive(request.active());
        }

        return PropertyResponseDto.from(propertyRepository.save(property));
    }

    public PropertyResponseDto updateProperty(UUID publicId, PropertyRequestDto request) {
        Property property = propertyRepository.findByPublicId(publicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);

        String normalizedCode = request.code().trim().toUpperCase(Locale.ROOT);
        if (!property.getCode().equalsIgnoreCase(normalizedCode)
                && propertyRepository.existsByCodeIgnoreCase(normalizedCode)) {
            throw new BusinessRuleException("Property code already exists: " + normalizedCode);
        }

        property.setCode(normalizedCode);
        property.setName(request.name().trim());
        if (request.brand() != null && !request.brand().isBlank()) {
            property.setBrand(request.brand().trim());
        }
        if (request.timezone() != null && !request.timezone().isBlank()) {
            property.setTimezone(request.timezone().trim());
        }
        if (request.currency() != null && !request.currency().isBlank()) {
            property.setCurrency(request.currency().trim().toUpperCase(Locale.ROOT));
        }
        property.setAddress(request.address().trim());
        if (request.countryCode() != null && !request.countryCode().isBlank()) {
            property.setCountryCode(request.countryCode().trim().toUpperCase(Locale.ROOT));
        }
        if (request.active() != null) {
            property.setActive(request.active());
        }

        return PropertyResponseDto.from(propertyRepository.save(property));
    }

    public void assignStaffToProperty(UUID propertyPublicId, UUID userPublicId, boolean primaryAssignment) {
        Property property = propertyRepository.findByPublicId(propertyPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        User user = userIdentityPort.findByPublicId(userPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        employeeAssignmentPort.assignUserToProperty(user.getId(), property.getId(), primaryAssignment);
    }

    public void removeStaffFromProperty(UUID propertyPublicId, UUID userPublicId) {
        Property property = propertyRepository.findByPublicId(propertyPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        User user = userIdentityPort.findByPublicId(userPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        employeeAssignmentPort.removeUserFromProperty(user.getId(), property.getId());
    }
}
