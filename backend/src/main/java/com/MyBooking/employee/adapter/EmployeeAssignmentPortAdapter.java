package com.MyBooking.employee.adapter;

import com.MyBooking.common.port.EmployeeAssignmentPort;
import com.MyBooking.employee.domain.EmployeePropertyAssignment;
import com.MyBooking.employee.repository.EmployeePropertyAssignmentRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;

@Component
public class EmployeeAssignmentPortAdapter implements EmployeeAssignmentPort {

    private final EmployeePropertyAssignmentRepository assignmentRepository;

    public EmployeeAssignmentPortAdapter(EmployeePropertyAssignmentRepository assignmentRepository) {
        this.assignmentRepository = assignmentRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public Set<Long> findAssignedPropertyIds(Long userId) {
        return assignmentRepository.findPropertyIdsByUserId(userId);
    }

    @Override
    @Transactional
    public void assignUserToProperty(Long userId, Long propertyId, boolean primaryAssignment) {
        EmployeePropertyAssignment assignment = assignmentRepository
                .findByUserIdAndPropertyId(userId, propertyId)
                .orElseGet(() -> new EmployeePropertyAssignment(userId, propertyId, primaryAssignment));
        assignment.setPrimaryAssignment(primaryAssignment);
        assignmentRepository.save(assignment);
    }

    @Override
    @Transactional
    public void removeUserFromProperty(Long userId, Long propertyId) {
        assignmentRepository.deleteByUserIdAndPropertyId(userId, propertyId);
    }
}
