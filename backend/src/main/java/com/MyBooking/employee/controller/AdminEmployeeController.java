package com.MyBooking.employee.controller;

import com.MyBooking.employee.domain.*;
import com.MyBooking.employee.dto.*;
import com.MyBooking.employee.service.EmployeeService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * IDP-T09 (ADR-0021 / 19th Tier A Entity):
 * Admin employee management controller resolving {@code {employeePublicId}} strictly from
 * dedicated {@code Employee.publicId} via {@code EmployeeRepository.findByPublicId} and
 * exposing distinct {@code employeePublicId} and {@code userPublicId} on {@link EmployeeResponseDto}.
 */
@RestController
@RequestMapping("/api/admin/employees")
@PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePropertyStaff(authentication)")
public class AdminEmployeeController {

    @Autowired
    private EmployeeService employeeService;

    // ==================== EMPLOYEE MANAGEMENT ====================

    @PostMapping
    public ResponseEntity<EmployeeResponseDto> createEmployee(@Valid @RequestBody EmployeeCreateRequestDto request) {
        Employee employee = employeeService.createEmployeeByUserPublicId(request.getUserPublicId(), request.getJobTitle());
        return ResponseEntity.status(HttpStatus.CREATED).body(convertToEmployeeResponseDto(employee));
    }

    @GetMapping("/{employeePublicId}")
    public ResponseEntity<EmployeeResponseDto> getEmployee(@PathVariable UUID employeePublicId) {
        Employee employee = employeeService.getEmployeeByPublicId(employeePublicId);
        return ResponseEntity.ok(convertToEmployeeResponseDto(employee));
    }

    @PutMapping("/{employeePublicId}")
    public ResponseEntity<EmployeeResponseDto> updateEmployee(
            @PathVariable UUID employeePublicId,
            @Valid @RequestBody EmployeeUpdateRequestDto request) {
        Employee employee = employeeService.updateEmployeeByPublicId(employeePublicId, request.getJobTitle(), request.getStatus());
        return ResponseEntity.ok(convertToEmployeeResponseDto(employee));
    }

    @DeleteMapping("/{employeePublicId}")
    public ResponseEntity<Void> deleteEmployee(@PathVariable UUID employeePublicId) {
        employeeService.deleteEmployeeByPublicId(employeePublicId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping
    public ResponseEntity<Page<EmployeeResponseDto>> searchEmployees(
            @RequestParam(required = false) EmployeeStatus status,
            @RequestParam(required = false) String jobTitle,
            @RequestParam(required = false) String firstName,
            @RequestParam(required = false) String lastName,
            @RequestParam(required = false) String email,
            Pageable pageable) {
        Page<Employee> employees = employeeService.searchEmployees(status, jobTitle, pageable);
        return ResponseEntity.ok(employees.map(this::convertToEmployeeResponseDto));
    }

    @GetMapping("/active")
    public ResponseEntity<List<EmployeeResponseDto>> getActiveEmployees() {
        List<EmployeeResponseDto> response = employeeService.getActiveEmployees().stream()
                .map(this::convertToEmployeeResponseDto)
                .toList();
        return ResponseEntity.ok(response);
    }

    @GetMapping("/job-title/{jobTitle}")
    public ResponseEntity<List<EmployeeResponseDto>> getEmployeesByJobTitle(@PathVariable String jobTitle) {
        List<EmployeeResponseDto> response = employeeService.getEmployeesByJobTitle(jobTitle).stream()
                .map(this::convertToEmployeeResponseDto)
                .toList();
        return ResponseEntity.ok(response);
    }

    // ==================== TASK MANAGEMENT ====================

    @PostMapping("/tasks")
    public ResponseEntity<TaskResponseDto> createTask(@Valid @RequestBody TaskCreateRequestDto request) {
        EmployeeTask task = employeeService.createTaskByEmployeePublicId(
            request.getEmployeePublicId(), request.getTitle(), request.getDescription());
        return ResponseEntity.status(HttpStatus.CREATED).body(convertToTaskResponseDto(task, request.getEmployeePublicId()));
    }

    @PutMapping("/tasks/{taskPublicId}")
    public ResponseEntity<TaskResponseDto> updateTask(
            @PathVariable UUID taskPublicId,
            @Valid @RequestBody TaskUpdateRequestDto request) {
        EmployeeTask task = employeeService.updateTaskStatusByPublicId(taskPublicId, request.getStatus(), request.getNote());
        return ResponseEntity.ok(convertToTaskResponseDto(task, employeeService.resolveEmployeePublicId(task.getEmployee().getId())));
    }

    @GetMapping("/tasks")
    public ResponseEntity<Page<TaskResponseDto>> getAllTasks(
            @RequestParam(required = false) TaskStatus status,
            Pageable pageable) {
        Page<EmployeeTask> tasks = employeeService.getAllTasks(status, pageable);
        return ResponseEntity.ok(tasks.map(t -> convertToTaskResponseDto(t, employeeService.resolveEmployeePublicId(t.getEmployee().getId()))));
    }

    @GetMapping("/{employeePublicId}/tasks")
    public ResponseEntity<Page<TaskResponseDto>> getEmployeeTasks(
            @PathVariable UUID employeePublicId,
            @RequestParam(required = false) TaskStatus status,
            Pageable pageable) {
        Page<EmployeeTask> tasks = employeeService.getEmployeeTasksByPublicId(employeePublicId, status, pageable);
        return ResponseEntity.ok(tasks.map(t -> convertToTaskResponseDto(t, employeePublicId)));
    }

    // ==================== LEAVE REQUEST MANAGEMENT ====================

    @PutMapping("/leave-requests/{requestPublicId}/approve")
    public ResponseEntity<LeaveRequestResponseDto> approveLeaveRequest(@PathVariable UUID requestPublicId) {
        LeaveRequest request = employeeService.approveLeaveRequestByPublicId(requestPublicId, null);
        return ResponseEntity.ok(convertToLeaveRequestResponseDto(request, employeeService.resolveEmployeePublicId(request.getEmployee().getId())));
    }

    @PutMapping("/leave-requests/{requestPublicId}/reject")
    public ResponseEntity<LeaveRequestResponseDto> rejectLeaveRequest(@PathVariable UUID requestPublicId) {
        LeaveRequest request = employeeService.rejectLeaveRequestByPublicId(requestPublicId, null);
        return ResponseEntity.ok(convertToLeaveRequestResponseDto(request, employeeService.resolveEmployeePublicId(request.getEmployee().getId())));
    }

    @GetMapping("/leave-requests/pending")
    public ResponseEntity<Page<LeaveRequestResponseDto>> getPendingLeaveRequests(Pageable pageable) {
        Page<LeaveRequest> requests = employeeService.getPendingLeaveRequests(pageable);
        return ResponseEntity.ok(requests.map(r -> convertToLeaveRequestResponseDto(r, employeeService.resolveEmployeePublicId(r.getEmployee().getId()))));
    }

    @GetMapping("/leave-requests")
    public ResponseEntity<Page<LeaveRequestResponseDto>> getAllLeaveRequests(
            @RequestParam(required = false) LeaveRequestStatus status,
            Pageable pageable) {
        Page<LeaveRequest> requests = employeeService.getAllLeaveRequests(status, pageable);
        return ResponseEntity.ok(requests.map(r -> convertToLeaveRequestResponseDto(r, employeeService.resolveEmployeePublicId(r.getEmployee().getId()))));
    }

    @GetMapping("/{employeePublicId}/leave-requests")
    public ResponseEntity<Page<LeaveRequestResponseDto>> getEmployeeLeaveRequests(
            @PathVariable UUID employeePublicId,
            @RequestParam(required = false) LeaveRequestStatus status,
            Pageable pageable) {
        Page<LeaveRequest> requests = employeeService.getEmployeeLeaveRequestsByPublicId(employeePublicId, status, pageable);
        return ResponseEntity.ok(requests.map(r -> convertToLeaveRequestResponseDto(r, employeePublicId)));
    }

    // ==================== TRAINING MANAGEMENT ====================

    @PostMapping("/trainings")
    public ResponseEntity<TrainingResponseDto> createTraining(@Valid @RequestBody TrainingCreateRequestDto request) {
        Training training = employeeService.createTraining(request.getTitle(), request.getStartDate(), request.getEndDate());
        return ResponseEntity.status(HttpStatus.CREATED).body(convertToTrainingResponseDto(training));
    }

    @PutMapping("/trainings/{trainingPublicId}")
    public ResponseEntity<TrainingResponseDto> updateTraining(
            @PathVariable UUID trainingPublicId,
            @Valid @RequestBody TrainingUpdateRequestDto request) {
        Training training = employeeService.updateTrainingByPublicId(
            trainingPublicId, request.getTitle(), request.getStartDate(), request.getEndDate());
        return ResponseEntity.ok(convertToTrainingResponseDto(training));
    }

    @DeleteMapping("/trainings/{trainingPublicId}")
    public ResponseEntity<Void> deleteTraining(@PathVariable UUID trainingPublicId) {
        employeeService.deleteTrainingByPublicId(trainingPublicId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/trainings")
    public ResponseEntity<Page<TrainingResponseDto>> getAllTrainings(Pageable pageable) {
        return ResponseEntity.ok(employeeService.getAllTrainings(pageable).map(this::convertToTrainingResponseDto));
    }

    @GetMapping("/trainings/{trainingPublicId}")
    public ResponseEntity<TrainingResponseDto> getTraining(@PathVariable UUID trainingPublicId) {
        return ResponseEntity.ok(convertToTrainingResponseDto(employeeService.getTrainingByPublicId(trainingPublicId)));
    }

    @PostMapping("/trainings/assign")
    public ResponseEntity<EmployeeTrainingResponseDto> assignTraining(@Valid @RequestBody EmployeeTrainingCreateRequestDto request) {
        EmployeeTraining et = employeeService.assignTrainingByPublicIds(request.getEmployeePublicId(), request.getTrainingPublicId());
        return ResponseEntity.status(HttpStatus.CREATED).body(convertToEmployeeTrainingResponseDto(et, request.getEmployeePublicId()));
    }

    @PutMapping("/trainings/{employeePublicId}/{trainingPublicId}/status")
    public ResponseEntity<EmployeeTrainingResponseDto> updateTrainingStatus(
            @PathVariable UUID employeePublicId,
            @PathVariable UUID trainingPublicId,
            @Valid @RequestBody EmployeeTrainingUpdateRequestDto request) {
        EmployeeTraining et = employeeService.updateEmployeeTrainingStatusByPublicIds(
            employeePublicId, trainingPublicId, request.getStatus());
        return ResponseEntity.ok(convertToEmployeeTrainingResponseDto(et, employeePublicId));
    }

    @GetMapping("/{employeePublicId}/trainings")
    public ResponseEntity<Page<EmployeeTrainingResponseDto>> getEmployeeTrainings(
            @PathVariable UUID employeePublicId,
            @RequestParam(required = false) TrainingStatus status,
            Pageable pageable) {
        Page<EmployeeTraining> trainings = employeeService.getEmployeeTrainingsByPublicId(employeePublicId, status, pageable);
        return ResponseEntity.ok(trainings.map(t -> convertToEmployeeTrainingResponseDto(t, employeePublicId)));
    }

    // ==================== SHIFT MANAGEMENT ====================

    @PostMapping("/shifts")
    public ResponseEntity<ShiftResponseDto> createShift(@Valid @RequestBody ShiftCreateRequestDto request) {
        Shift shift = employeeService.createShiftByEmployeePublicId(
            request.getEmployeePublicId(), request.getStartAt(), request.getEndAt());
        return ResponseEntity.status(HttpStatus.CREATED).body(convertToShiftResponseDto(shift, request.getEmployeePublicId()));
    }

    @PutMapping("/shifts/{shiftPublicId}")
    public ResponseEntity<ShiftResponseDto> updateShift(
            @PathVariable UUID shiftPublicId,
            @Valid @RequestBody ShiftUpdateRequestDto request) {
        Shift shift = employeeService.updateShiftByPublicId(shiftPublicId, request.getStartAt(), request.getEndAt());
        return ResponseEntity.ok(convertToShiftResponseDto(shift, employeeService.resolveEmployeePublicId(shift.getEmployee().getId())));
    }

    @DeleteMapping("/shifts/{shiftPublicId}")
    public ResponseEntity<Void> deleteShift(@PathVariable UUID shiftPublicId) {
        employeeService.deleteShiftByPublicId(shiftPublicId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/shifts")
    public ResponseEntity<Page<ShiftResponseDto>> getAllShifts(Pageable pageable) {
        Page<Shift> shifts = employeeService.getAllShifts(pageable);
        return ResponseEntity.ok(shifts.map(s -> convertToShiftResponseDto(s, employeeService.resolveEmployeePublicId(s.getEmployee().getId()))));
    }

    @GetMapping("/shifts/{shiftPublicId}")
    public ResponseEntity<ShiftResponseDto> getShift(@PathVariable UUID shiftPublicId) {
        Shift shift = employeeService.getShiftByPublicId(shiftPublicId);
        return ResponseEntity.ok(convertToShiftResponseDto(shift, employeeService.resolveEmployeePublicId(shift.getEmployee().getId())));
    }

    @GetMapping("/{employeePublicId}/shifts")
    public ResponseEntity<Page<ShiftResponseDto>> getEmployeeShifts(
            @PathVariable UUID employeePublicId,
            Pageable pageable) {
        Page<Shift> shifts = employeeService.getEmployeeShiftsByPublicId(employeePublicId, pageable);
        return ResponseEntity.ok(shifts.map(s -> convertToShiftResponseDto(s, employeePublicId)));
    }

    // ==================== STATISTICS ====================

    @GetMapping("/statistics")
    public ResponseEntity<EmployeeStatisticsDto> getEmployeeStatistics() {
        return ResponseEntity.ok(employeeService.getEmployeeStatisticsAsDto());
    }

    // ==================== AVAILABILITY CHECKS ====================

    @GetMapping("/{employeePublicId}/availability")
    public ResponseEntity<EmployeeAvailabilityDto> checkEmployeeAvailability(@PathVariable UUID employeePublicId) {
        Employee employee = employeeService.getEmployeeByPublicId(employeePublicId);
        Long userId = employee.getUserId();
        boolean available = employeeService.isEmployeeAvailableForTask(userId);

        String reason = "ACTIVE";
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            reason = "INACTIVE";
        } else if (employeeService.hasInProgressTraining(userId)) {
            reason = "IN_TRAINING";
        } else if (!employeeService.isEmployeeAvailableForShift(userId, LocalDate.now())) {
            reason = "ON_LEAVE";
        }

        return ResponseEntity.ok(new EmployeeAvailabilityDto(
            employee.getPublicId(),
            employee.getUser().getFirstName() + " " + employee.getUser().getLastName(),
            available,
            reason
        ));
    }

    // ==================== DTO CONVERSION METHODS ====================

    private EmployeeResponseDto convertToEmployeeResponseDto(Employee employee) {
        return new EmployeeResponseDto(
            employee.getPublicId(),
            employee.getUser().getPublicId(),
            employee.getUser().getEmail(),
            employee.getUser().getFirstName(),
            employee.getUser().getLastName(),
            employee.getStatus(),
            employee.getJobTitle(),
            employee.getDepartment(),
            employee.getCreatedAt(),
            employee.getUpdatedAt()
        );
    }

    private TaskResponseDto convertToTaskResponseDto(EmployeeTask task, UUID employeePublicId) {
        UUID resolvedEmpPublicId = employeePublicId != null ? employeePublicId : task.getEmployee().getPublicId();
        return new TaskResponseDto(
            task.getPublicId(),
            resolvedEmpPublicId,
            task.getEmployee().getFirstName() + " " + task.getEmployee().getLastName(),
            task.getEmployee().getEmail(),
            task.getTitle(),
            task.getDescription(),
            task.getStatus(),
            task.getNote(),
            task.getPhotoUrl(),
            task.getCreatedAt(),
            task.getUpdatedAt()
        );
    }

    private LeaveRequestResponseDto convertToLeaveRequestResponseDto(LeaveRequest request, UUID employeePublicId) {
        UUID resolvedEmpPublicId = employeePublicId != null ? employeePublicId : request.getEmployee().getPublicId();
        return new LeaveRequestResponseDto(
            request.getPublicId(),
            resolvedEmpPublicId,
            request.getEmployee().getFirstName() + " " + request.getEmployee().getLastName(),
            request.getEmployee().getEmail(),
            request.getFromDate(),
            request.getToDate(),
            request.getStatus(),
            request.getReason()
        );
    }

    private TrainingResponseDto convertToTrainingResponseDto(Training training) {
        return new TrainingResponseDto(
            training.getPublicId(),
            training.getTitle(),
            training.getStartDate(),
            training.getEndDate()
        );
    }

    private EmployeeTrainingResponseDto convertToEmployeeTrainingResponseDto(EmployeeTraining et, UUID employeePublicId) {
        UUID resolvedEmpPublicId = employeePublicId != null ? employeePublicId : et.getEmployee().getPublicId();
        return new EmployeeTrainingResponseDto(
            resolvedEmpPublicId,
            et.getEmployee().getFirstName() + " " + et.getEmployee().getLastName(),
            et.getEmployee().getEmail(),
            et.getTraining().getPublicId(),
            et.getTraining().getTitle(),
            et.getTraining().getStartDate(),
            et.getTraining().getEndDate(),
            et.getStatus(),
            et.getAssignedAt(),
            et.getCompletedAt()
        );
    }

    private ShiftResponseDto convertToShiftResponseDto(Shift shift, UUID employeePublicId) {
        UUID resolvedEmpPublicId = employeePublicId != null ? employeePublicId : shift.getEmployee().getPublicId();
        return new ShiftResponseDto(
            shift.getPublicId(),
            resolvedEmpPublicId,
            shift.getEmployee().getFirstName() + " " + shift.getEmployee().getLastName(),
            shift.getEmployee().getEmail(),
            shift.getStartAt(),
            shift.getEndAt()
        );
    }
}
