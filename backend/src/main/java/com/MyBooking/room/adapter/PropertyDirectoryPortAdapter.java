package com.MyBooking.room.adapter;

import com.MyBooking.common.port.PropertyDirectoryPort;
import com.MyBooking.room.repository.PropertyRepository;
import org.springframework.stereotype.Component;

import java.util.Set;

@Component
public class PropertyDirectoryPortAdapter implements PropertyDirectoryPort {

    private final PropertyRepository propertyRepository;

    public PropertyDirectoryPortAdapter(PropertyRepository propertyRepository) {
        this.propertyRepository = propertyRepository;
    }

    @Override
    public Set<Long> findAllActivePropertyIds() {
        return propertyRepository.findAllActivePropertyIds();
    }

    @Override
    public boolean existsActiveById(Long propertyId) {
        return propertyRepository.findById(propertyId)
                .map(p -> p.isActive())
                .orElse(false);
    }
}
