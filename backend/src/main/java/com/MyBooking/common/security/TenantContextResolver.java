package com.MyBooking.common.security;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.common.port.EmployeeAssignmentPort;
import com.MyBooking.common.port.PropertyDirectoryPort;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Set;
import java.util.stream.Collectors;

/**
 * IDP-T07 / P4-W2-T01:
 * Authoritative DB-backed multi-property tenancy context resolver.
 *
 * <ul>
 *   <li>{@code CLIENT}: returns {@link Set#of()} (guests book across any active property; scoped by {@code clientId}).</li>
 *   <li>{@code ADMIN}: resolves all active property IDs from {@code room.property} via {@link PropertyDirectoryPort}.</li>
 *   <li>{@code EMPLOYEE}: resolves strictly the user's assigned active property IDs from
 *       {@code work.employee_property_assignment} via {@link EmployeeAssignmentPort}, failing closed
 *       in multi-property deployments when a staff member has no explicit assignments.</li>
 * </ul>
 */
@Component
public class TenantContextResolver {

    private final Long defaultPropertyId;
    private final PropertyDirectoryPort propertyDirectoryPort;
    private final EmployeeAssignmentPort employeeAssignmentPort;

    public TenantContextResolver(Long defaultPropertyId) {
        this(defaultPropertyId, null, null);
    }

    @Autowired
    public TenantContextResolver(
            @Value("${app.tenancy.default-property-id:1}") Long defaultPropertyId,
            @Autowired(required = false) PropertyDirectoryPort propertyDirectoryPort,
            @Autowired(required = false) EmployeeAssignmentPort employeeAssignmentPort
    ) {
        if (defaultPropertyId == null || defaultPropertyId <= 0) {
            throw new IllegalStateException("app.tenancy.default-property-id must be a positive property ID");
        }
        this.defaultPropertyId = defaultPropertyId;
        this.propertyDirectoryPort = propertyDirectoryPort;
        this.employeeAssignmentPort = employeeAssignmentPort;
    }

    public Long getDefaultPropertyId() {
        return defaultPropertyId;
    }

    public Set<Long> resolveAssignedPropertyIds(User user) {
        if (user == null || user.getRole() == null
                || user.getRole() == Role.CLIENT || user.getRole() == Role.GUEST) {
            return Set.of();
        }

        Set<Long> activePropertyIds = propertyDirectoryPort != null
                ? propertyDirectoryPort.findAllActivePropertyIds()
                : Set.of();

        if (user.getRole().hasCrossPropertyReadAccess()) {
            return activePropertyIds.isEmpty() ? Set.of(defaultPropertyId) : Set.copyOf(activePropertyIds);
        }

        if (employeeAssignmentPort != null && user.getId() != null) {
            Set<Long> assigned = employeeAssignmentPort.findAssignedPropertyIds(user.getId());
            if (!assigned.isEmpty()) {
                if (activePropertyIds.isEmpty()) {
                    return Set.copyOf(assigned);
                }
                return assigned.stream()
                        .filter(activePropertyIds::contains)
                        .collect(Collectors.toUnmodifiableSet());
            }
            // Fail closed when multiple properties exist and staff has no explicit assignment
            if (activePropertyIds.size() > 1) {
                return Set.of();
            }
        }

        return Set.of(defaultPropertyId);
    }
}
