package com.MyBooking.common.security;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.employee.domain.Employee;
import com.MyBooking.employee.domain.EmployeeStatus;
import com.MyBooking.employee.repository.EmployeeRepository;
import com.MyBooking.hotel_management.HotelManagementApplication;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * P4-W2-T02: 10-Role Granular Hospitality RBAC Verification Matrix.
 *
 * <p>Verifies positive least-privilege access and fail-closed {@code 401}/{@code 403} denials
 * across all 10 canonical hospitality roles: {@code GUEST}, {@code CLIENT}, {@code HOUSEKEEPING},
 * {@code MAINTENANCE}, {@code FRONT_DESK}, {@code EVENT_COORDINATOR}, {@code REVENUE_MANAGER},
 * {@code PROPERTY_MANAGER}, {@code SUPER_ADMIN}, and read-only {@code AUDITOR}.
 */
@SpringBootTest(classes = HotelManagementApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class GranularRbacMatrixTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EmployeeRepository employeeRepository;

    private static final String SAMPLE_PROPERTY_JSON = """
            {
              "code": "OVLK-RBAC",
              "name": "RBAC Test Hotel",
              "address": "100 Test Blvd",
              "countryCode": "FR",
              "currency": "EUR"
            }
            """;

    private static final String SAMPLE_ROOM_JSON = """
            {
              "number": "999",
              "roomType": "SINGLE",
              "capacity": 1,
              "price": 120.00,
              "currency": "EUR",
              "status": "AVAILABLE"
            }
            """;

    private Authentication createAuth(Role role, Department dept) {
        String email = role.name().toLowerCase() + ".rbac@test.local";
        User user = userRepository.saveAndFlush(new User(
                role.name(), "Persona", email, null,
                "+33600000100", "Hotel HQ", LocalDate.of(1990, 1, 1), role));

        boolean activeEmp = false;
        if (role.requiresActiveEmployeeRecord()) {
            Employee emp = new Employee();
            emp.setUser(user);
            emp.setDepartment(dept != null ? dept : Department.ALL);
            emp.setJobTitle(role.name());
            emp.setStatus(EmployeeStatus.ACTIVE);
            employeeRepository.saveAndFlush(emp);
            activeEmp = true;
        }

        Set<Long> properties = (role == Role.CLIENT || role == Role.GUEST) ? Set.of() : Set.of(1L);
        UserPrincipal principal = new UserPrincipal(
                user.getId(), user.getPublicId(), user.getEmail(),
                role, dept, activeEmp, properties, true);
        return new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
    }

    @Test
    @DisplayName("Role 1 (GUEST): Public catalog allowed (200); protected admin/write routes denied (401)")
    void guestRole_PublicOnly() throws Exception {
        mockMvc.perform(get("/api/properties")).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/analytics/dashboard")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/properties").contentType(MediaType.APPLICATION_JSON).content(SAMPLE_PROPERTY_JSON))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Role 2 (CLIENT): Self profile allowed (200); admin analytics, reservations, and property writes denied (403)")
    void clientRole_SelfServiceOnly() throws Exception {
        Authentication auth = createAuth(Role.CLIENT, null);
        mockMvc.perform(get("/api/auth/me").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/reservations").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/properties").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_PROPERTY_JSON))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Role 3 (HOUSEKEEPING): Room status & tasks allowed (200); analytics, room catalog writes, and admin bookings denied (403)")
    void housekeepingRole_RoomStatusAndTasksOnly() throws Exception {
        Authentication auth = createAuth(Role.HOUSEKEEPING, Department.HOUSEKEEPING);
        mockMvc.perform(get("/api/rooms/employee/search").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/employee/tasks").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/reservations").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/rooms").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_ROOM_JSON))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Role 4 (MAINTENANCE): Room status & tasks allowed (200); analytics, room catalog writes, and events denied (403)")
    void maintenanceRole_EngineeringAndTasksOnly() throws Exception {
        Authentication auth = createAuth(Role.MAINTENANCE, Department.MAINTENANCE);
        mockMvc.perform(get("/api/rooms/employee/search").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/employee/tasks").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/events").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/rooms").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_ROOM_JSON))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Role 5 (FRONT_DESK): Reservations allowed (200); analytics, room catalog writes, and property creation denied (403)")
    void frontDeskRole_ReservationsAllowed_PricingAndPropertiesDenied() throws Exception {
        Authentication auth = createAuth(Role.FRONT_DESK, Department.FRONT_DESK);
        mockMvc.perform(get("/api/admin/reservations").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/employee/reservations/search").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/rooms").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_ROOM_JSON))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/properties").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_PROPERTY_JSON))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Role 6 (EVENT_COORDINATOR): Admin events allowed (200); analytics, room reservations, and room catalog writes denied (403)")
    void eventCoordinatorRole_EventsAllowed_BookingsAndAnalyticsDenied() throws Exception {
        Authentication auth = createAuth(Role.EVENT_COORDINATOR, Department.ALL);
        mockMvc.perform(get("/api/admin/events").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/reservations").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/rooms").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_ROOM_JSON))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Role 7 (REVENUE_MANAGER): Analytics & reservation reads allowed (200); HR admin and property creation denied (403)")
    void revenueManagerRole_AnalyticsAndRatesAllowed_HrAndPropertiesDenied() throws Exception {
        Authentication auth = createAuth(Role.REVENUE_MANAGER, Department.MANAGEMENT);
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/reservations").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/employees").with(authentication(auth))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/properties").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_PROPERTY_JSON))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Role 8 (PROPERTY_MANAGER): Property operations allowed (200); global property creation denied (403)")
    void propertyManagerRole_PropertyOpsAllowed_GlobalPropertyCreationDenied() throws Exception {
        Authentication auth = createAuth(Role.PROPERTY_MANAGER, Department.MANAGEMENT);
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/reservations").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/events").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/employees").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(post("/api/properties").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_PROPERTY_JSON))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Role 9 (SUPER_ADMIN): Full global platform access including property creation (201) and user admin (200)")
    void superAdminRole_FullGlobalAccess() throws Exception {
        Authentication auth = createAuth(Role.SUPER_ADMIN, Department.ALL);
        mockMvc.perform(get("/api/properties/all").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/employees").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/auth/users").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(post("/api/properties").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_PROPERTY_JSON))
                .andExpect(status().isCreated());
    }

    @Test
    @DisplayName("Role 10 (AUDITOR): Cross-property GET reads allowed (200); EVERY mutation strictly denied (403)")
    void auditorRole_StrictlyReadOnlyAcrossAllModules() throws Exception {
        Authentication auth = createAuth(Role.AUDITOR, null);

        // Allowed read-only views
        mockMvc.perform(get("/api/properties/all").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/reservations").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/events").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/auth/users").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/loyalty/accounts").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/loyalty/transactions").with(authentication(auth))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/loyalty/statistics").with(authentication(auth))).andExpect(status().isOk());

        // Strict fail-closed 403 on EVERY mutation (POST / PUT / PATCH / DELETE)
        mockMvc.perform(post("/api/properties").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_PROPERTY_JSON))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/rooms").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content(SAMPLE_ROOM_JSON))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/loyalty/earn-points").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/loyalty/redeem-points").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/admin/reservations/" + UUID.randomUUID()).with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(patch("/api/rooms/employee/" + UUID.randomUUID() + "/status").with(authentication(auth))
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/admin/loyalty/accounts/" + UUID.randomUUID()).with(authentication(auth)))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/rooms/" + UUID.randomUUID()).with(authentication(auth)))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/admin/events/" + UUID.randomUUID()).with(authentication(auth)))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/auth/users/" + UUID.randomUUID()).with(authentication(auth)))
                .andExpect(status().isForbidden());
    }
}
