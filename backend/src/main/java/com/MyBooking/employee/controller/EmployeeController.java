package com.MyBooking.employee.controller;

import com.MyBooking.common.security.UserPrincipal;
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
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.UUID;

/**
 * IDP-T09 (ADR-0021 / T-06 / T-07 / T-08):
 * Employee self-service workspace controller enforcing {@code @hotelSecurity.isActiveEmployee}
 * and {@code hasDefaultPropertyAccess}, RFC 9562 UUIDv7 identifiers, dedicated
 * {@code Employee.publicId} ({@code employeePublicId}), and anti-oracle 404 task ownership.
 */
@RestController
@RequestMapping("/api/employee")
@PreAuthorize("hasAnyRole('EMPLOYEE', 'HOUSEKEEPING', 'MAINTENANCE', 'FRONT_DESK', 'EVENT_COORDINATOR', 'REVENUE_MANAGER', 'PROPERTY_MANAGER') and @hotelSecurity.isActiveEmployee(authentication) and @hotelSecurity.hasDefaultPropertyAccess(authentication)")
public class EmployeeController {

    @Autowired
    private EmployeeService employeeService;

    // ==================== EMPLOYEE PROFILE ====================

    @GetMapping("/profile")
    public ResponseEntity<EmployeeResponseDto> getMyProfile(@AuthenticationPrincipal UserPrincipal principal) {
        Employee employee = employeeService.getEmployeeByUserId(principal.getId());
        return ResponseEntity.ok(convertToEmployeeResponseDto(employee));
    }

    // ==================== TASK MANAGEMENT ====================

    @GetMapping("/tasks")
    public ResponseEntity<Page<TaskResponseDto>> getMyTasks(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) TaskStatus status,
            Pageable pageable) {
        UUID empPublicId = employeeService.resolveEmployeePublicId(principal.getId());
        Page<EmployeeTask> tasks = employeeService.getEmployeeTasks(principal.getId(), status, pageable);
        return ResponseEntity.ok(tasks.map(t -> convertToTaskResponseDto(t, empPublicId)));
    }

    @PutMapping("/tasks/{taskPublicId}")
    public ResponseEntity<TaskResponseDto> updateMyTask(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID taskPublicId,
            @Valid @RequestBody TaskUpdateRequestDto request) {
        EmployeeTask updatedTask = employeeService.updateMyTaskByPublicId(
            principal.getId(), taskPublicId, request.getStatus(), request.getNote());
        UUID empPublicId = employeeService.resolveEmployeePublicId(principal.getId());
        return ResponseEntity.ok(convertToTaskResponseDto(updatedTask, empPublicId));
    }

    // ==================== LEAVE REQUEST MANAGEMENT ====================

    @PostMapping("/leave-requests")
    public ResponseEntity<LeaveRequestResponseDto> createLeaveRequest(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody LeaveRequestCreateRequestDto request) {
        LeaveRequest leaveRequest = employeeService.createLeaveRequest(
            principal.getId(), request.getFromDate(), request.getToDate(), request.getReason());
        UUID empPublicId = employeeService.resolveEmployeePublicId(principal.getId());
        return ResponseEntity.status(HttpStatus.CREATED).body(convertToLeaveRequestResponseDto(leaveRequest, empPublicId));
    }

    @GetMapping("/leave-requests")
    public ResponseEntity<Page<LeaveRequestResponseDto>> getMyLeaveRequests(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) LeaveRequestStatus status,
            Pageable pageable) {
        UUID empPublicId = employeeService.resolveEmployeePublicId(principal.getId());
        Page<LeaveRequest> requests = employeeService.getEmployeeLeaveRequests(principal.getId(), status, pageable);
        return ResponseEntity.ok(requests.map(r -> convertToLeaveRequestResponseDto(r, empPublicId)));
    }

    // ==================== TRAINING MANAGEMENT ====================

    @GetMapping("/trainings")
    public ResponseEntity<Page<EmployeeTrainingResponseDto>> getMyTrainings(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) TrainingStatus status,
            Pageable pageable) {
        UUID empPublicId = employeeService.resolveEmployeePublicId(principal.getId());
        Page<EmployeeTraining> trainings = employeeService.getEmployeeTrainings(principal.getId(), status, pageable);
        return ResponseEntity.ok(trainings.map(t -> convertToEmployeeTrainingResponseDto(t, empPublicId)));
    }

    @PutMapping("/trainings/{trainingPublicId}/status")
    public ResponseEntity<EmployeeTrainingResponseDto> updateMyTrainingStatus(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID trainingPublicId,
            @Valid @RequestBody EmployeeTrainingUpdateRequestDto request) {
        EmployeeTraining employeeTraining = employeeService.updateMyTrainingStatusByPublicId(
            principal.getId(), trainingPublicId, request.getStatus());
        UUID empPublicId = employeeService.resolveEmployeePublicId(principal.getId());
        return ResponseEntity.ok(convertToEmployeeTrainingResponseDto(employeeTraining, empPublicId));
    }

    // ==================== SHIFT MANAGEMENT ====================

    @GetMapping("/shifts")
    public ResponseEntity<Page<ShiftResponseDto>> getMyShifts(
            @AuthenticationPrincipal UserPrincipal principal,
            Pageable pageable) {
        UUID empPublicId = employeeService.resolveEmployeePublicId(principal.getId());
        Page<Shift> shifts = employeeService.getEmployeeShifts(principal.getId(), pageable);
        return ResponseEntity.ok(shifts.map(s -> convertToShiftResponseDto(s, empPublicId)));
    }

    // ==================== AVAILABILITY CHECKS ====================

    @GetMapping("/availability")
    public ResponseEntity<EmployeeAvailabilityDto> checkMyAvailability(@AuthenticationPrincipal UserPrincipal principal) {
        Long userId = principal.getId();
        boolean available = employeeService.isEmployeeAvailableForTask(userId);
        Employee employee = employeeService.getEmployeeByUserId(userId);

        String reason = "ACTIVE";
        if (employee.getStatus() != EmployeeStatus.ACTIVE) {
            reason = "INACTIVE";
        } else if (employeeService.hasInProgressTraining(userId)) {
            reason = "IN_TRAINING";
        } else if (!employeeService.isEmployeeAvailableForShift(userId, LocalDate.now())) {
            reason = "ON_LEAVE";
        }

        EmployeeAvailabilityDto response = new EmployeeAvailabilityDto(
            employee.getPublicId(),
            employee.getUser().getFirstName() + " " + employee.getUser().getLastName(),
            available,
            reason
        );
        return ResponseEntity.ok(response);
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
