package com.MyBooking.common.port;

import java.util.Set;

/**
 * Cross-module port owned by the {@code employee} bounded context.
 * Resolves and manages staff-to-property assignments without exposing
 * {@code EmployeePropertyAssignmentRepository} outside {@code employee}.
 */
public interface EmployeeAssignmentPort {

    Set<Long> findAssignedPropertyIds(Long userId);

    void assignUserToProperty(Long userId, Long propertyId, boolean primaryAssignment);

    void removeUserFromProperty(Long userId, Long propertyId);
}
