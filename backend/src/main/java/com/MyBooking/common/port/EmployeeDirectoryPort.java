package com.MyBooking.common.port;

import com.MyBooking.auth.domain.User;
import com.MyBooking.employee.domain.Employee;

import java.util.Optional;

/**
 * Cross-module port owned by the {@code employee} bounded context.
 * Decouples {@code auth} and {@code announcement} from {@code EmployeeRepository}.
 */
public interface EmployeeDirectoryPort {

    Optional<Employee> findByUserId(Long userId);

    void ensureDefaultEmployeeRecord(User user);

    void deleteByUserIdIfPresent(Long userId);
}
