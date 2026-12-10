//Employee Management - CRUD operations for employees
//Task Management - Assign, update, and track employee tasks
//Leave Request Management - Handle leave requests with overlap validation
//Training Management - Manage employee training assignments
//Shift Management - Handle employee shifts and scheduling
//HR Analytics - Statistics and reporting/analytics

package com.MyBooking.employee.service;

import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.domain.Role;
import com.MyBooking.common.port.UserIdentityPort;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.NotFoundException;
import com.MyBooking.common.security.HotelSecurityEvaluator;
import com.MyBooking.employee.domain.*;
import com.MyBooking.employee.repository.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class EmployeeService {

    @Autowired
    private EmployeeRepository employeeRepository;

    @Autowired
    private EmployeeTaskRepository employeeTaskRepository;

    @Autowired
    private LeaveRequestRepository leaveRequestRepository;

    @Autowired
    private TrainingRepository trainingRepository;

    @Autowired
    private EmployeeTrainingRepository employeeTrainingRepository;

    @Autowired
    private ShiftRepository shiftRepository;

    @Autowired
    private UserIdentityPort userIdentityPort;

    // ==================== EMPLOYEE MANAGEMENT ====================

    /**
     * Create a new employee
     */
    public Employee createEmployee(Long userId, String jobTitle) {
        // Validate user exists and is not already an employee
        User user = userIdentityPort.findById(userId)
            .orElseThrow(() -> new NotFoundException("User not found with ID: " + userId));

        if (employeeRepository.existsByUserId(userId)) {
            throw new BusinessRuleException("User is already an employee");
        }

        // Create employee
        Employee employee = new Employee(user, EmployeeStatus.ACTIVE, jobTitle);
        return employeeRepository.save(employee);
    }

    /**
     * Update employee information
     */
    public Employee updateEmployee(Long userId, String jobTitle, EmployeeStatus status) {
        Employee employee = getEmployeeByUserId(userId);
        
        if (jobTitle != null) {
            employee.setJobTitle(jobTitle);
        }
        if (status != null) {
            employee.setStatus(status);
        }
        
        return employeeRepository.save(employee);
    }

    /**
     * Deactivate an employee
     */
    public void deactivateEmployee(Long userId, String reason) {
        Employee employee = getEmployeeByUserId(userId);
        employee.setStatus(EmployeeStatus.INACTIVE);
        employeeRepository.save(employee);
    }
    
    /**
     * Delete an employee (soft delete by setting status to INACTIVE)
     */
    public void deleteEmployee(Long userId) {
        Employee employee = getEmployeeByUserId(userId);
        employee.setStatus(EmployeeStatus.INACTIVE);
        employeeRepository.save(employee);
    }

    /**
     * Get employee by user ID
     */
    @Transactional(readOnly = true)
    public Employee getEmployeeByUserId(Long userId) {
        return employeeRepository.findByUserId(userId)
            .orElseThrow(() -> new NotFoundException("Employee not found with user ID: " + userId));
    }

    /**
     * Search employees with criteria
     */
    @Transactional(readOnly = true)
    public Page<Employee> searchEmployees(EmployeeStatus status, String jobTitle, Pageable pageable) {
        // Use a simpler approach to avoid the CONCAT issue
        if (status != null && jobTitle != null) {
            return employeeRepository.findByStatusAndJobTitle(status, jobTitle, pageable);
        } else if (status != null) {
            return employeeRepository.findByStatus(status, pageable);
        } else if (jobTitle != null) {
            return employeeRepository.findByJobTitle(jobTitle, pageable);
        } else {
            return employeeRepository.findAll(pageable);
        }
    }

    /**
     * Get all active employees
     */
    @Transactional(readOnly = true)
    public List<Employee> getActiveEmployees() {
        return employeeRepository.findActiveEmployees();
    }

    /**
     * Get employees by job title
     */
    @Transactional(readOnly = true)
    public List<Employee> getEmployeesByJobTitle(String jobTitle) {
        return employeeRepository.findByJobTitle(jobTitle);
    }

    /**
     * Get active employee count
     */
    @Transactional(readOnly = true)
    public long getActiveEmployeeCount() {
        return employeeRepository.countByStatus(EmployeeStatus.ACTIVE);
    }

    // ==================== TASK MANAGEMENT ====================

    /**
     * Create a new task for an employee
     */
    public EmployeeTask createTask(Long employeeId, String title, String description) {
        // Validate employee exists and is active (with pessimistic lock to serialize concurrent assignments)
        Employee employee = employeeRepository.findByUserIdForUpdate(employeeId)
            .orElseThrow(() -> new NotFoundException("Employee not found with user ID: " + employeeId));
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            throw new BusinessRuleException("Cannot assign task to inactive employee");
        }

        LocalDate today = LocalDate.now();
        User employeeUser = employee.getUser();

        // Check if employee is in training today
        if (employeeTrainingRepository.existsOverlappingInProgressTraining(employeeUser, today, today)) {
            throw new BusinessRuleException("Cannot assign task to employee currently in training");
        }

        // Check if employee has approved leave today (INV-EMP-001)
        if (leaveRequestRepository.existsByEmployeeAndStatusAndFromDateLessThanEqualAndToDateGreaterThanEqual(
                employeeUser, LeaveRequestStatus.APPROVED, today, today)) {
            throw new BusinessRuleException("Cannot assign task to employee currently on approved leave");
        }

        EmployeeTask task = new EmployeeTask(employeeUser, title, description, TaskStatus.TODO);
        return employeeTaskRepository.save(task);
    }

    /**
     * Update task status
     */
    public EmployeeTask updateTaskStatus(Long taskId, TaskStatus status, String note) {
        EmployeeTask task = employeeTaskRepository.findById(taskId)
            .orElseThrow(() -> new NotFoundException("Task not found with ID: " + taskId));

        task.setStatus(status);
        if (note != null) {
            task.setNote(note);
        }

        return employeeTaskRepository.save(task);
    }

    /**
     * Get tasks for an employee
     */
    @Transactional(readOnly = true)
    public Page<EmployeeTask> getEmployeeTasks(Long employeeId, TaskStatus status, Pageable pageable) {
        User employee = getEmployeeByUserId(employeeId).getUser();
        
        if (status != null) {
            return employeeTaskRepository.findByEmployeeAndStatus(employee, status, pageable);
        } else {
            return employeeTaskRepository.findByEmployee(employee, pageable);
        }
    }

    /**
     * Get all tasks with status
     */
    @Transactional(readOnly = true)
    public Page<EmployeeTask> getAllTasks(TaskStatus status, Pageable pageable) {
        if (status != null) {
            return employeeTaskRepository.findByStatus(status, pageable);
        } else {
            return employeeTaskRepository.findAll(pageable);
        }
    }

    // ==================== LEAVE REQUEST MANAGEMENT ====================

    /**
     * Create a leave request
     */
    public LeaveRequest createLeaveRequest(Long employeeId, LocalDate fromDate, LocalDate toDate, String reason) {
        // Validate employee exists and is active (with pessimistic lock to serialize concurrent leave requests)
        Employee employee = employeeRepository.findByUserIdForUpdate(employeeId)
            .orElseThrow(() -> new NotFoundException("Employee not found with user ID: " + employeeId));
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            throw new BusinessRuleException("Cannot create leave request for inactive employee");
        }

        // Validate date range
        if (fromDate == null || toDate == null) {
            throw new BusinessRuleException("Leave start date and end date are required");
        }
        if (fromDate.isAfter(toDate)) {
            throw new BusinessRuleException("Leave start date cannot be after end date");
        }

        if (fromDate.isBefore(LocalDate.now())) {
            throw new BusinessRuleException("Leave start date cannot be in the past");
        }

        // Check for overlapping leave requests (REJECTED requests do not block re-submission)
        List<LeaveRequest> overlappingRequests = leaveRequestRepository
            .findOverlappingLeaveRequestsForEmployeeId(employeeId, fromDate, toDate)
            .stream()
            .filter(lr -> lr.getStatus() != LeaveRequestStatus.REJECTED)
            .toList();
        
        if (!overlappingRequests.isEmpty()) {
            throw new BusinessRuleException("Employee already has overlapping leave request");
        }

        // Check for overlapping training
        if (hasOverlappingTraining(employeeId, fromDate, toDate)) {
            throw new BusinessRuleException("Employee has overlapping training during requested leave period");
        }

        LeaveRequest leaveRequest = new LeaveRequest(employee.getUser(), fromDate, toDate, 
            LeaveRequestStatus.PENDING, reason);
        return leaveRequestRepository.save(leaveRequest);
    }

    /**
     * Approve a leave request
     */
    public LeaveRequest approveLeaveRequest(Long requestId, String approverNote) {
        LeaveRequest request = leaveRequestRepository.findByIdForUpdate(requestId)
            .orElseThrow(() -> new NotFoundException("Leave request not found with ID: " + requestId));

        if (request.getStatus() != LeaveRequestStatus.PENDING) {
            throw new BusinessRuleException("Only pending leave requests can be approved");
        }

        Long employeeId = request.getEmployee().getId();
        employeeRepository.findByUserIdForUpdate(employeeId)
            .orElseThrow(() -> new NotFoundException("Employee not found with user ID: " + employeeId));

        List<Shift> overlappingShifts = shiftRepository.findOverlappingShiftsForEmployeeId(
            request.getFromDate().atStartOfDay(),
            request.getToDate().atTime(23, 59, 59),
            employeeId
        );
        if (!overlappingShifts.isEmpty()) {
            throw new BusinessRuleException("Cannot approve leave: employee has overlapping shifts");
        }

        if (hasOverlappingTraining(employeeId, request.getFromDate(), request.getToDate())) {
            throw new BusinessRuleException("Cannot approve leave: employee has overlapping training");
        }

        request.setStatus(LeaveRequestStatus.APPROVED);
        return leaveRequestRepository.save(request);
    }

    /**
     * Reject a leave request
     */
    public LeaveRequest rejectLeaveRequest(Long requestId, String rejectionReason) {
        LeaveRequest request = leaveRequestRepository.findByIdForUpdate(requestId)
            .orElseThrow(() -> new NotFoundException("Leave request not found with ID: " + requestId));

        if (request.getStatus() != LeaveRequestStatus.PENDING) {
            throw new BusinessRuleException("Only pending leave requests can be rejected");
        }

        request.setStatus(LeaveRequestStatus.REJECTED);
        return leaveRequestRepository.save(request);
    }

    /**
     * Get leave requests for an employee
     */
    @Transactional(readOnly = true)
    public Page<LeaveRequest> getEmployeeLeaveRequests(Long employeeId, LeaveRequestStatus status, Pageable pageable) {
        User employee = getEmployeeByUserId(employeeId).getUser();
        
        if (status != null) {
            return leaveRequestRepository.findByEmployeeAndStatus(employee, status, pageable);
        } else {
            return leaveRequestRepository.findByEmployee(employee, pageable);
        }
    }

    /**
     * Get all pending leave requests
     */
    @Transactional(readOnly = true)
    public Page<LeaveRequest> getPendingLeaveRequests(Pageable pageable) {
        return leaveRequestRepository.findByStatus(LeaveRequestStatus.PENDING, pageable);
    }

    /**
     * Get all leave requests with optional status filter
     */
    @Transactional(readOnly = true)
    public Page<LeaveRequest> getAllLeaveRequests(LeaveRequestStatus status, Pageable pageable) {
        if (status != null) {
            return leaveRequestRepository.findByStatus(status, pageable);
        } else {
            return leaveRequestRepository.findAll(pageable);
        }
    }

    // ==================== TRAINING MANAGEMENT ====================

    /**
     * Assign training to an employee
     */
    public EmployeeTraining assignTraining(Long employeeId, Long trainingId) {
        // Validate employee exists and is active (with pessimistic lock to serialize concurrent training assignments)
        Employee employee = employeeRepository.findByUserIdForUpdate(employeeId)
            .orElseThrow(() -> new NotFoundException("Employee not found with user ID: " + employeeId));
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            throw new BusinessRuleException("Cannot assign training to inactive employee");
        }

        // Validate training exists
        Training training = trainingRepository.findById(trainingId)
            .orElseThrow(() -> new NotFoundException("Training not found with ID: " + trainingId));

        // Check for overlapping training
        if (hasOverlappingTraining(employeeId, training.getStartDate(), training.getEndDate())) {
            throw new BusinessRuleException("Employee already has overlapping training");
        }

        // Check for overlapping approved leave
        boolean hasApprovedLeave = leaveRequestRepository
            .findOverlappingLeaveRequestsForEmployeeId(employeeId, training.getStartDate(), training.getEndDate())
            .stream()
            .anyMatch(lr -> lr.getStatus() == LeaveRequestStatus.APPROVED);
        if (hasApprovedLeave) {
            throw new BusinessRuleException("Employee has approved leave overlapping with training dates");
        }

        // Check if employee is already assigned to this training
        if (employeeTrainingRepository.existsByEmployeeAndTraining(employee.getUser(), training)) {
            throw new BusinessRuleException("Employee is already assigned to this training");
        }

        EmployeeTraining employeeTraining = new EmployeeTraining(employee.getUser(), training, TrainingStatus.ASSIGNED);
        return employeeTrainingRepository.save(employeeTraining);
    }

    /**
     * Get active trainings for an employee
     */
    @Transactional(readOnly = true)
    public List<EmployeeTraining> getActiveTrainings(Long employeeId) {
        User employee = getEmployeeByUserId(employeeId).getUser();
        return employeeTrainingRepository.findByEmployeeAndStatus(employee, TrainingStatus.IN_PROGRESS);
    }

    /**
     * Check if employee has any in-progress training
     */
    @Transactional(readOnly = true)
    public boolean hasInProgressTraining(Long employeeId) {
        User employee = getEmployeeByUserId(employeeId).getUser();
        return employeeTrainingRepository.existsByEmployeeAndStatus(employee, TrainingStatus.IN_PROGRESS);
    }

    /**
     * Check if employee has overlapping training in date range
     */
    @Transactional(readOnly = true)
    public boolean hasOverlappingTraining(Long employeeId, LocalDate fromDate, LocalDate toDate) {
        User employee = getEmployeeByUserId(employeeId).getUser();
        return employeeTrainingRepository.existsOverlappingActiveTraining(employee, fromDate, toDate);
    }

    /**
     * Get employees in training on a specific date
     */
    @Transactional(readOnly = true)
    public List<Employee> getEmployeesInTraining(LocalDate date) {
        return employeeRepository.findEmployeesInTrainingOnDate(date);
    }

    /**
     * Get training assignments for an employee
     */
    @Transactional(readOnly = true)
    public Page<EmployeeTraining> getEmployeeTrainings(Long employeeId, TrainingStatus status, Pageable pageable) {
        User employee = getEmployeeByUserId(employeeId).getUser();
        
        if (status != null) {
            return employeeTrainingRepository.findByEmployeeAndStatus(employee, status, pageable);
        } else {
            return employeeTrainingRepository.findByEmployee(employee, pageable);
        }
    }

    /**
     * Create a new training
     */
    public Training createTraining(String title, LocalDate startDate, LocalDate endDate) {
        // Validate date range
        if (startDate == null || endDate == null) {
            throw new BusinessRuleException("Training start date and end date are required");
        }
        if (startDate.isAfter(endDate)) {
            throw new BusinessRuleException("Training start date cannot be after end date");
        }

        if (startDate.isBefore(LocalDate.now())) {
            throw new BusinessRuleException("Training start date cannot be in the past");
        }

        // Check for overlapping trainings
        List<Training> overlappingTrainings = trainingRepository.findOverlappingTrainings(startDate, endDate);
        if (!overlappingTrainings.isEmpty()) {
            throw new BusinessRuleException("Training overlaps with existing training");
        }

        Training training = new Training(title, startDate, endDate);
        return trainingRepository.save(training);
    }

    /**
     * Update training information
     */
    public Training updateTraining(Long trainingId, String title, LocalDate startDate, LocalDate endDate) {
        Training training = trainingRepository.findById(trainingId)
            .orElseThrow(() -> new NotFoundException("Training not found with ID: " + trainingId));

        // Validate date range
        if (startDate == null || endDate == null) {
            throw new BusinessRuleException("Training start date and end date are required");
        }
        if (startDate.isAfter(endDate)) {
            throw new BusinessRuleException("Training start date cannot be after end date");
        }

        // Check for overlapping trainings (excluding current training)
        List<Training> overlappingTrainings = trainingRepository.findOverlappingTrainingsExcluding(trainingId, startDate, endDate);
        if (!overlappingTrainings.isEmpty()) {
            throw new BusinessRuleException("Training overlaps with existing training");
        }

        // Check if any employees are assigned to this training and would be affected
        if (employeeTrainingRepository.existsByTraining(training)) {
            throw new BusinessRuleException("Cannot update training that has employee assignments");
        }

        training.setTitle(title);
        training.setStartDate(startDate);
        training.setEndDate(endDate);
        return trainingRepository.save(training);
    }

    /**
     * Delete a training
     */
    public void deleteTraining(Long trainingId) {
        Training training = trainingRepository.findById(trainingId)
            .orElseThrow(() -> new NotFoundException("Training not found with ID: " + trainingId));

        // Check if any employees are assigned to this training
        if (employeeTrainingRepository.existsByTraining(training)) {
            throw new BusinessRuleException("Cannot delete training that has employee assignments");
        }

        trainingRepository.delete(training);
    }

    /**
     * Get training by ID
     */
    @Transactional(readOnly = true)
    public Training getTraining(Long trainingId) {
        return trainingRepository.findById(trainingId)
            .orElseThrow(() -> new NotFoundException("Training not found with ID: " + trainingId));
    }

    /**
     * Get all trainings with pagination
     */
    @Transactional(readOnly = true)
    public Page<Training> getAllTrainings(Pageable pageable) {
        return trainingRepository.findAll(pageable);
    }

    /**
     * Search trainings with criteria
     */
    @Transactional(readOnly = true)
    public Page<Training> searchTrainings(String title, LocalDate startDate, LocalDate endDate, Pageable pageable) {
        if (title != null && !title.trim().isEmpty()) {
            return trainingRepository.findByTitleContaining(title.trim(), pageable);
        } else if (startDate != null && endDate != null) {
            return trainingRepository.findByStartDateBetween(startDate, endDate, pageable);
        } else if (startDate != null) {
            return trainingRepository.findByStartDateAfter(startDate, pageable);
        } else if (endDate != null) {
            return trainingRepository.findByEndDateBefore(endDate, pageable);
        } else {
            return trainingRepository.findAll(pageable);
        }
    }

    /**
     * Update employee training status
     */
    public EmployeeTraining updateEmployeeTrainingStatus(Long employeeId, Long trainingId, TrainingStatus status) {
        // Validate employee exists with pessimistic lock
        Employee employee = employeeRepository.findByUserIdForUpdate(employeeId)
            .orElseThrow(() -> new NotFoundException("Employee not found with user ID: " + employeeId));
        
        // Validate training exists
        Training training = trainingRepository.findById(trainingId)
            .orElseThrow(() -> new NotFoundException("Training not found with ID: " + trainingId));

        // Find the employee training assignment
        EmployeeTraining employeeTraining = employeeTrainingRepository.findByEmployeeAndTraining(employee.getUser(), training)
            .stream()
            .findFirst()
            .orElseThrow(() -> new NotFoundException("Employee training assignment not found"));

        // Validate status transition
        TrainingStatus currentStatus = employeeTraining.getStatus();
        if (currentStatus == TrainingStatus.COMPLETED) {
            throw new BusinessRuleException("Cannot change status of completed training");
        }

        if (status == TrainingStatus.COMPLETED && currentStatus != TrainingStatus.IN_PROGRESS) {
            throw new BusinessRuleException("Training must be in progress before it can be completed");
        }

        employeeTraining.setStatus(status);
        
        // Set completion date if training is completed
        if (status == TrainingStatus.COMPLETED) {
            employeeTraining.setCompletedAt(LocalDateTime.now());
        }

        return employeeTrainingRepository.save(employeeTraining);
    }

    // ==================== AVAILABILITY CHECKS ====================

    /**
     * Check if employee is available for shift on a specific date
     */
    @Transactional(readOnly = true)
    public boolean isEmployeeAvailableForShift(Long employeeId, LocalDate date) {
        Employee employee = getEmployeeByUserId(employeeId);
        
        // Check if employee is active
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            return false;
        }

        User employeeUser = employee.getUser();

        // Check if employee is in training on this date
        if (employeeTrainingRepository.existsOverlappingActiveTraining(employeeUser, date, date)) {
            return false;
        }

        // Check if employee has approved leave on this date
        return !leaveRequestRepository.existsByEmployeeAndStatusAndFromDateLessThanEqualAndToDateGreaterThanEqual(
                employeeUser, LeaveRequestStatus.APPROVED, date, date);
    }

    /**
     * Check if employee is available for task assignment on a specific date
     */
    @Transactional(readOnly = true)
    public boolean isEmployeeAvailableForTask(Long employeeId, LocalDate date) {
        Employee employee = getEmployeeByUserId(employeeId);
        
        // Check if employee is active
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            return false;
        }

        User employeeUser = employee.getUser();

        // Check if employee is in training on this date
        if (employeeTrainingRepository.existsOverlappingActiveTraining(employeeUser, date, date)) {
            return false;
        }

        // Check if employee has approved leave on this date (INV-EMP-001)
        return !leaveRequestRepository.existsByEmployeeAndStatusAndFromDateLessThanEqualAndToDateGreaterThanEqual(
                employeeUser, LeaveRequestStatus.APPROVED, date, date);
    }

    /**
     * Check if employee is available for task assignment
     */
    @Transactional(readOnly = true)
    public boolean isEmployeeAvailableForTask(Long employeeId) {
        return isEmployeeAvailableForTask(employeeId, LocalDate.now());
    }

    // ==================== SHIFT MANAGEMENT ====================

    /**
     * Create a new shift for an employee
     */
    public Shift createShift(Long employeeId, LocalDateTime startAt, LocalDateTime endAt) {
        // Validate employee exists and is active (with pessimistic lock to serialize concurrent shift assignments)
        Employee employee = employeeRepository.findByUserIdForUpdate(employeeId)
            .orElseThrow(() -> new NotFoundException("Employee not found with user ID: " + employeeId));
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            throw new BusinessRuleException("Cannot assign shift to inactive employee");
        }

        // Validate time range
        validateShiftTimeRange(startAt, endAt);

        // Check for overlapping shifts
        List<Shift> overlappingShifts = shiftRepository.findOverlappingShiftsForEmployeeId(startAt, endAt, employeeId);
        if (!overlappingShifts.isEmpty()) {
            throw new BusinessRuleException("Employee already has overlapping shift");
        }

        // Check if employee is available for shift across the full date range
        ensureEmployeeAvailableForShiftRange(employee, startAt.toLocalDate(), endAt.toLocalDate());

        Shift shift = new Shift(employee.getUser(), startAt, endAt);
        return shiftRepository.save(shift);
    }

    /**
     * Update shift information
     */
    public Shift updateShift(Long shiftId, LocalDateTime startAt, LocalDateTime endAt) {
        Shift shift = shiftRepository.findById(shiftId)
            .orElseThrow(() -> new NotFoundException("Shift not found with ID: " + shiftId));

        // Lock employee record to serialize concurrent shift updates
        Employee employee = employeeRepository.findByUserIdForUpdate(shift.getEmployee().getId())
            .orElseThrow(() -> new NotFoundException("Employee not found with user ID: " + shift.getEmployee().getId()));

        // Validate time range
        validateShiftTimeRange(startAt, endAt);

        // Check for overlapping shifts (excluding current shift) using database query
        List<Shift> overlappingShifts = shiftRepository.findOverlappingShiftsForEmployeeIdExcludingShiftId(
            startAt, endAt, shift.getEmployee().getId(), shiftId);
        if (!overlappingShifts.isEmpty()) {
            throw new BusinessRuleException("Employee already has overlapping shift");
        }

        // Check if employee is available for shift across the full date range
        ensureEmployeeAvailableForShiftRange(employee, startAt.toLocalDate(), endAt.toLocalDate());

        shift.setStartAt(startAt);
        shift.setEndAt(endAt);
        return shiftRepository.save(shift);
    }

    private void validateShiftTimeRange(LocalDateTime startAt, LocalDateTime endAt) {
        if (startAt == null || endAt == null) {
            throw new BusinessRuleException("Shift start time and end time are required");
        }
        if (!endAt.isAfter(startAt)) {
            throw new BusinessRuleException("Shift end time must be after start time");
        }
        if (startAt.isBefore(LocalDateTime.now())) {
            throw new BusinessRuleException("Shift start time cannot be in the past");
        }
    }

    private void ensureEmployeeAvailableForShiftRange(Employee employee, LocalDate startDate, LocalDate endDate) {
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            throw new BusinessRuleException("Employee is not active for shift");
        }
        User employeeUser = employee.getUser();
        if (employeeTrainingRepository.existsOverlappingActiveTraining(employeeUser, startDate, endDate)) {
            throw new BusinessRuleException("Employee has overlapping training during shift period");
        }
        if (leaveRequestRepository.existsByEmployeeAndStatusAndFromDateLessThanEqualAndToDateGreaterThanEqual(
                employeeUser, LeaveRequestStatus.APPROVED, endDate, startDate)) {
            throw new BusinessRuleException("Employee has approved leave during shift period");
        }
    }

    /**
     * Delete a shift
     */
    public void deleteShift(Long shiftId) {
        Shift shift = shiftRepository.findById(shiftId)
            .orElseThrow(() -> new NotFoundException("Shift not found with ID: " + shiftId));

        shiftRepository.delete(shift);
    }

    /**
     * Get shift by ID
     */
    @Transactional(readOnly = true)
    public Shift getShift(Long shiftId) {
        return shiftRepository.findById(shiftId)
            .orElseThrow(() -> new NotFoundException("Shift not found with ID: " + shiftId));
    }

    /**
     * Get shifts for an employee with pagination
     */
    @Transactional(readOnly = true)
    public Page<Shift> getEmployeeShifts(Long employeeId, Pageable pageable) {
        Employee employee = getEmployeeByUserId(employeeId);
        return shiftRepository.findByEmployee(employee.getUser(), pageable);
    }

    /**
     * Get all shifts with pagination
     */
    @Transactional(readOnly = true)
    public Page<Shift> getAllShifts(Pageable pageable) {
        return shiftRepository.findAll(pageable);
    }

    /**
     * Search shifts with criteria
     */
    @Transactional(readOnly = true)
    public Page<Shift> searchShifts(Long employeeId, LocalDateTime startAt, LocalDateTime endAt, Pageable pageable) {
        return shiftRepository.searchShifts(employeeId, startAt, endAt, pageable);
    }

    // ==================== STATISTICS AND ANALYTICS ====================

    /**
     * Get employee statistics
     */
    @Transactional(readOnly = true)
    public EmployeeStatistics getEmployeeStatistics() {
        long totalEmployees = employeeRepository.count();
        long activeEmployees = employeeRepository.countByStatus(EmployeeStatus.ACTIVE);
        long inactiveEmployees = employeeRepository.countByStatus(EmployeeStatus.INACTIVE);
        
        long pendingLeaveRequests = leaveRequestRepository.countByStatus(LeaveRequestStatus.PENDING);
        long approvedLeaveRequests = leaveRequestRepository.countByStatus(LeaveRequestStatus.APPROVED);
        
        long inProgressTrainings = employeeTrainingRepository.countByStatus(TrainingStatus.IN_PROGRESS);
        long completedTrainings = employeeTrainingRepository.countByStatus(TrainingStatus.COMPLETED);
        
        return new EmployeeStatistics(
            totalEmployees, activeEmployees, inactiveEmployees,
            pendingLeaveRequests, approvedLeaveRequests,
            inProgressTrainings, completedTrainings
        );
    }

    /**
     * Get employee statistics as DTO
     */
    @Transactional(readOnly = true)
    public com.MyBooking.employee.dto.EmployeeStatisticsDto getEmployeeStatisticsAsDto() {
        long totalEmployees = employeeRepository.count();
        long activeEmployees = employeeRepository.countByStatus(EmployeeStatus.ACTIVE);
        long inactiveEmployees = employeeRepository.countByStatus(EmployeeStatus.INACTIVE);
        
        long pendingLeaveRequests = leaveRequestRepository.countByStatus(LeaveRequestStatus.PENDING);
        long approvedLeaveRequests = leaveRequestRepository.countByStatus(LeaveRequestStatus.APPROVED);
        
        long inProgressTrainings = employeeTrainingRepository.countByStatus(TrainingStatus.IN_PROGRESS);
        long completedTrainings = employeeTrainingRepository.countByStatus(TrainingStatus.COMPLETED);
        
        return new com.MyBooking.employee.dto.EmployeeStatisticsDto(
                totalEmployees, activeEmployees, inactiveEmployees,
                pendingLeaveRequests, approvedLeaveRequests,
                inProgressTrainings, completedTrainings);
    }

    /**
     * Get distinct job titles
     */
    @Transactional(readOnly = true)
    public List<String> getDistinctJobTitles() {
        return employeeRepository.findDistinctJobTitles();
    }

    /**
     * Get employees created in last N days
     */
    @Transactional(readOnly = true)
    public List<Employee> getEmployeesCreatedInLastDays(int days) {
        LocalDateTime date = LocalDateTime.now().minusDays(days);
        return employeeRepository.getEmployeesCreatedInLastDays(date);
    }

    @Transactional(readOnly = true)
    public java.util.Map<String, Long> getTaskStatusCounts() {
        long todo = employeeTaskRepository.countByStatus(TaskStatus.TODO);
        long inProgress = employeeTaskRepository.countByStatus(TaskStatus.IN_PROGRESS);
        long done = employeeTaskRepository.countByStatus(TaskStatus.DONE);
        java.util.Map<String, Long> counts = new java.util.HashMap<>();
        counts.put("todo", todo);
        counts.put("inProgress", inProgress);
        counts.put("done", done);
        counts.put("total", todo + inProgress + done);
        return counts;
    }

    @Transactional(readOnly = true)
    public long getRejectedLeaveRequestsCount() {
        return leaveRequestRepository.countByStatus(LeaveRequestStatus.REJECTED);
    }

    // ==================== IDP-T09 UUIDv7 PUBLIC API METHODS ====================

    @Transactional(readOnly = true)
    public Employee getEmployeeByPublicId(UUID employeePublicId) {
        return employeeRepository.findByPublicId(employeePublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    @Transactional(readOnly = true)
    public UUID resolveEmployeePublicId(Long userId) {
        if (userId == null) {
            return null;
        }
        return employeeRepository.findByUserId(userId)
                .map(Employee::getPublicId)
                .orElse(null);
    }

    public Employee createEmployeeByUserPublicId(UUID userPublicId, String jobTitle) {
        User user = userIdentityPort.findByPublicId(userPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return createEmployee(user.getId(), jobTitle);
    }

    public Employee updateEmployeeByPublicId(UUID employeePublicId, String jobTitle, EmployeeStatus status) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        return updateEmployee(employee.getUserId(), jobTitle, status);
    }

    public void deleteEmployeeByPublicId(UUID employeePublicId) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        deleteEmployee(employee.getUserId());
    }

    public EmployeeTask createTaskByEmployeePublicId(UUID employeePublicId, String title, String description) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        return createTask(employee.getUserId(), title, description);
    }

    public EmployeeTask updateMyTaskByPublicId(Long callerUserId, UUID taskPublicId, TaskStatus status, String note) {
        EmployeeTask owned = employeeTaskRepository.findByPublicIdAndEmployeeId(taskPublicId, callerUserId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return updateTaskStatus(owned.getId(), status, note);
    }

    public EmployeeTask updateTaskStatusByPublicId(UUID taskPublicId, TaskStatus status, String note) {
        EmployeeTask task = employeeTaskRepository.findByPublicId(taskPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return updateTaskStatus(task.getId(), status, note);
    }

    @Transactional(readOnly = true)
    public Page<EmployeeTask> getEmployeeTasksByPublicId(UUID employeePublicId, TaskStatus status, Pageable pageable) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        return getEmployeeTasks(employee.getUserId(), status, pageable);
    }

    public LeaveRequest approveLeaveRequestByPublicId(UUID requestPublicId, String adminNote) {
        LeaveRequest req = leaveRequestRepository.findByPublicId(requestPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return approveLeaveRequest(req.getId(), adminNote);
    }

    public LeaveRequest rejectLeaveRequestByPublicId(UUID requestPublicId, String adminNote) {
        LeaveRequest req = leaveRequestRepository.findByPublicId(requestPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
        return rejectLeaveRequest(req.getId(), adminNote);
    }

    @Transactional(readOnly = true)
    public Page<LeaveRequest> getEmployeeLeaveRequestsByPublicId(UUID employeePublicId, LeaveRequestStatus status, Pageable pageable) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        return getEmployeeLeaveRequests(employee.getUserId(), status, pageable);
    }

    @Transactional(readOnly = true)
    public Training getTrainingByPublicId(UUID trainingPublicId) {
        return trainingRepository.findByPublicId(trainingPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    public Training updateTrainingByPublicId(UUID trainingPublicId, String title, LocalDate startDate, LocalDate endDate) {
        Training training = getTrainingByPublicId(trainingPublicId);
        return updateTraining(training.getId(), title, startDate, endDate);
    }

    public void deleteTrainingByPublicId(UUID trainingPublicId) {
        Training training = getTrainingByPublicId(trainingPublicId);
        deleteTraining(training.getId());
    }

    public EmployeeTraining assignTrainingByPublicIds(UUID employeePublicId, UUID trainingPublicId) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        Training training = getTrainingByPublicId(trainingPublicId);
        return assignTraining(employee.getUserId(), training.getId());
    }

    public EmployeeTraining updateMyTrainingStatusByPublicId(Long callerUserId, UUID trainingPublicId, TrainingStatus status) {
        Training training = getTrainingByPublicId(trainingPublicId);
        return updateEmployeeTrainingStatus(callerUserId, training.getId(), status);
    }

    public EmployeeTraining updateEmployeeTrainingStatusByPublicIds(UUID employeePublicId, UUID trainingPublicId, TrainingStatus status) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        Training training = getTrainingByPublicId(trainingPublicId);
        return updateEmployeeTrainingStatus(employee.getUserId(), training.getId(), status);
    }

    @Transactional(readOnly = true)
    public Page<EmployeeTraining> getEmployeeTrainingsByPublicId(UUID employeePublicId, TrainingStatus status, Pageable pageable) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        return getEmployeeTrainings(employee.getUserId(), status, pageable);
    }

    public Shift createShiftByEmployeePublicId(UUID employeePublicId, LocalDateTime startAt, LocalDateTime endAt) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        return createShift(employee.getUserId(), startAt, endAt);
    }

    @Transactional(readOnly = true)
    public Shift getShiftByPublicId(UUID shiftPublicId) {
        return shiftRepository.findByPublicId(shiftPublicId)
                .orElseThrow(HotelSecurityEvaluator::resourceNotFound);
    }

    public Shift updateShiftByPublicId(UUID shiftPublicId, LocalDateTime startAt, LocalDateTime endAt) {
        Shift shift = getShiftByPublicId(shiftPublicId);
        return updateShift(shift.getId(), startAt, endAt);
    }

    public void deleteShiftByPublicId(UUID shiftPublicId) {
        Shift shift = getShiftByPublicId(shiftPublicId);
        deleteShift(shift.getId());
    }

    @Transactional(readOnly = true)
    public Page<Shift> getEmployeeShiftsByPublicId(UUID employeePublicId, Pageable pageable) {
        Employee employee = getEmployeeByPublicId(employeePublicId);
        return getEmployeeShifts(employee.getUserId(), pageable);
    }
}

// Statistics DTO
class EmployeeStatistics {
    private final long totalEmployees;
    private final long activeEmployees;
    private final long inactiveEmployees;
    private final long pendingLeaveRequests;
    private final long approvedLeaveRequests;
    private final long inProgressTrainings;
    private final long completedTrainings;

    public EmployeeStatistics(long totalEmployees, long activeEmployees, long inactiveEmployees,
                            long pendingLeaveRequests, long approvedLeaveRequests,
                            long inProgressTrainings, long completedTrainings) {
        this.totalEmployees = totalEmployees;
        this.activeEmployees = activeEmployees;
        this.inactiveEmployees = inactiveEmployees;
        this.pendingLeaveRequests = pendingLeaveRequests;
        this.approvedLeaveRequests = approvedLeaveRequests;
        this.inProgressTrainings = inProgressTrainings;
        this.completedTrainings = completedTrainings;
    }

    // Getters
    public long getTotalEmployees() { return totalEmployees; }
    public long getActiveEmployees() { return activeEmployees; }
    public long getInactiveEmployees() { return inactiveEmployees; }
    public long getPendingLeaveRequests() { return pendingLeaveRequests; }
    public long getApprovedLeaveRequests() { return approvedLeaveRequests; }
    public long getInProgressTrainings() { return inProgressTrainings; }
    public long getCompletedTrainings() { return completedTrainings; }
}