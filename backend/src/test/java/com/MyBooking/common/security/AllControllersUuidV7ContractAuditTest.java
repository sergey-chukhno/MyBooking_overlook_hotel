package com.MyBooking.common.security;

import com.MyBooking.analytics.controller.AnalyticsController;
import com.MyBooking.announcement.controller.AnnouncementController;
import com.MyBooking.auth.controller.AuthController;
import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.employee.controller.AdminEmployeeController;
import com.MyBooking.employee.controller.EmployeeController;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.event.controller.AdminEventController;
import com.MyBooking.event.controller.EventBookingController;
import com.MyBooking.event.controller.EventController;
import com.MyBooking.feedback.controller.AdminFeedbackController;
import com.MyBooking.feedback.controller.FeedbackController;
import com.MyBooking.feedback.controller.FeedbackReplyController;
import com.MyBooking.hotel_management.HotelManagementApplication;
import com.MyBooking.installation.controller.InstallationController;
import com.MyBooking.loyalty.controller.AdminLoyaltyController;
import com.MyBooking.loyalty.controller.LoyaltyController;
import com.MyBooking.reservation.controller.AdminReservationController;
import com.MyBooking.reservation.controller.ClientReservationController;
import com.MyBooking.reservation.controller.EmployeeReservationController;
import com.MyBooking.room.controller.PropertyController;
import com.MyBooking.room.controller.RoomAttributeController;
import com.MyBooking.room.controller.RoomController;
import com.MyBooking.room.controller.RoomPhotoController;
import com.MyBooking.room.controller.VirtualSuiteController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import jakarta.persistence.Entity;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;

import java.lang.reflect.Method;
import java.lang.reflect.Parameter;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * IDP-T08 / IDP-T09 / P4-W4-T04 (Gate 2 — Backend Cutover Gate):
 * Architectural fitness test verifying across ALL 22 backend REST controllers:
 * <ol>
 *   <li>Zero {@code @PathVariable} or {@code @RequestParam} parameters accept {@code Long}/{@code long} entity IDs.</li>
 *   <li>Zero controller {@code @RequestBody} parameters or return types serialize/deserialize raw JPA {@code @Entity} classes.</li>
 *   <li>{@link AnalyticsController} enforces {@code ADMIN}-only RBAC and leaks zero internal {@code BIGINT} IDs.</li>
 * </ol>
 */
@SpringBootTest(classes = HotelManagementApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AllControllersUuidV7ContractAuditTest {

    private static final List<Class<?>> ALL_22_CONTROLLERS = List.of(
        // Part 1 (IDP-T08) — 9 controllers
        AuthController.class,
        RoomController.class,
        InstallationController.class,
        ClientReservationController.class,
        EmployeeReservationController.class,
        AdminReservationController.class,
        FeedbackController.class,
        FeedbackReplyController.class,
        AdminFeedbackController.class,
        // Part 2 (IDP-T09) — 9 controllers
        EventController.class,
        EventBookingController.class,
        AdminEventController.class,
        LoyaltyController.class,
        AdminLoyaltyController.class,
        AnnouncementController.class,
        EmployeeController.class,
        AdminEmployeeController.class,
        AnalyticsController.class,
        // Wave 4 Track 4A (P4-W4-T01..T04) — 4 controllers
        PropertyController.class,
        RoomAttributeController.class,
        VirtualSuiteController.class,
        RoomPhotoController.class
    );

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;

    @Test
    @DisplayName("Gate 2 Audit: All 22 REST controllers expose zero Long/long path/query IDs and zero raw JPA @Entity payloads")
    void all22Controllers_ShouldHaveZeroLongPathOrQueryParamsAndZeroRawJpaEntities() {
        assertThat(ALL_22_CONTROLLERS).hasSize(22);
        List<String> violations = new ArrayList<>();

        for (Class<?> controller : ALL_22_CONTROLLERS) {
            for (Method method : controller.getDeclaredMethods()) {
                for (Parameter param : method.getParameters()) {
                    boolean isExternalParam = param.isAnnotationPresent(PathVariable.class)
                        || param.isAnnotationPresent(RequestParam.class);
                    if (isExternalParam && (param.getType().equals(Long.class) || param.getType().equals(long.class))) {
                        violations.add(controller.getSimpleName() + "." + method.getName()
                            + "(" + param.getName() + ": " + param.getType().getSimpleName() + ")");
                    }
                    if (param.isAnnotationPresent(RequestBody.class) && containsJpaEntity(param.getParameterizedType())) {
                        violations.add("RAW_ENTITY_INPUT: " + controller.getSimpleName() + "." + method.getName()
                            + "(" + param.getParameterizedType().getTypeName() + ")");
                    }
                }
                if (containsJpaEntity(method.getGenericReturnType())) {
                    violations.add("RAW_ENTITY_OUTPUT: " + controller.getSimpleName() + "." + method.getName()
                        + " -> " + method.getGenericReturnType().getTypeName());
                }
            }
        }

        assertThat(violations)
            .as("All 18 controllers must use UUIDv7 external parameters and narrow DTOs (zero raw JPA @Entity or Long IDs)")
            .isEmpty();
    }

    @Test
    @DisplayName("IDP-T09: AnalyticsController enforces ADMIN-only RBAC and returns zero internal BIGINT IDs")
    void analyticsController_ShouldEnforceAdminRbacAndZeroBigintLeaks() throws Exception {
        User client = saveUser("anl-client-" + UUID.randomUUID() + "@test.com", Role.CLIENT);
        User employee = saveUser("anl-emp-" + UUID.randomUUID() + "@test.com", Role.EMPLOYEE);
        User admin = saveUser("anl-admin-" + UUID.randomUUID() + "@test.com", Role.ADMIN);

        Authentication clientAuth = authFor(client, null, false, Set.of());
        Authentication empAuth = authFor(employee, Department.FRONT_DESK, true, Set.of(1L));
        Authentication adminAuth = authFor(admin, Department.MANAGEMENT, false, Set.of(1L));

        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(clientAuth)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(empAuth)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/analytics/employees/performance").with(authentication(empAuth)))
            .andExpect(status().isForbidden());

        MvcResult dashboardRes = mockMvc.perform(get("/api/admin/analytics/dashboard").with(authentication(adminAuth)))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode dashboardJson = objectMapper.readTree(dashboardRes.getResponse().getContentAsString());
        assertThat(dashboardJson.has("id")).isFalse();
        assertThat(dashboardJson.has("employeeId")).isFalse();
        assertThat(dashboardJson.has("userId")).isFalse();

        MvcResult perfRes = mockMvc.perform(get("/api/admin/analytics/employees/performance").with(authentication(adminAuth)))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode perfJson = objectMapper.readTree(perfRes.getResponse().getContentAsString());
        assertThat(perfJson.has("id")).isFalse();
        assertThat(perfJson.has("employeeId")).isFalse();
    }

    private boolean containsJpaEntity(Type type) {
        if (type instanceof Class<?> clazz) {
            return clazz.isAnnotationPresent(Entity.class);
        }
        if (type instanceof ParameterizedType pt) {
            if (containsJpaEntity(pt.getRawType())) {
                return true;
            }
            for (Type arg : pt.getActualTypeArguments()) {
                if (containsJpaEntity(arg)) {
                    return true;
                }
            }
        }
        return false;
    }

    private User saveUser(String email, Role role) {
        User user = new User("Test", role.name(), email, null,
            "+33612345678", "10 Main St", LocalDate.of(1990, 1, 1), role);
        user.setEnabled(true);
        return userRepository.saveAndFlush(user);
    }

    private Authentication authFor(User user, Department dept, boolean activeEmployee, Set<Long> propertyIds) {
        UserPrincipal principal = new UserPrincipal(
            user.getId(),
            user.getPublicId(),
            user.getEmail(),
            user.getRole(),
            dept,
            activeEmployee,
            propertyIds,
            user.isEnabled()
        );
        return new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
    }
}
