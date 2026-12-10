package com.MyBooking.employee.adapter;

import com.MyBooking.auth.domain.User;
import com.MyBooking.common.port.EmployeeDirectoryPort;
import com.MyBooking.employee.domain.Employee;
import com.MyBooking.employee.domain.EmployeeStatus;
import com.MyBooking.employee.repository.EmployeeRepository;
import org.springframework.stereotype.Component;

import java.util.Optional;

@Component
public class EmployeeDirectoryPortAdapter implements EmployeeDirectoryPort {

    private final EmployeeRepository employeeRepository;

    public EmployeeDirectoryPortAdapter(EmployeeRepository employeeRepository) {
        this.employeeRepository = employeeRepository;
    }

    @Override
    public Optional<Employee> findByUserId(Long userId) {
        return employeeRepository.findByUserId(userId);
    }

    @Override
    public void ensureDefaultEmployeeRecord(User user) {
        if (employeeRepository.existsByUserId(user.getId())) {
            return;
        }
        Employee employee = new Employee();
        employee.setUser(user);
        employee.setStatus(EmployeeStatus.ACTIVE);
        employee.setJobTitle("General Employee");
        employeeRepository.save(employee);
    }

    @Override
    public void deleteByUserIdIfPresent(Long userId) {
        employeeRepository.findByUserId(userId).ifPresent(employeeRepository::delete);
    }
}
