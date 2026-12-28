package com.MyBooking.common.security;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.common.port.EmployeeAssignmentPort;
import com.MyBooking.common.port.PropertyDirectoryPort;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.employee.domain.Employee;
import com.MyBooking.employee.domain.EmployeeStatus;
import com.MyBooking.employee.repository.EmployeePropertyAssignmentRepository;
import com.MyBooking.employee.repository.EmployeeRepository;
import com.MyBooking.hotel_management.HotelManagementApplication;
import com.MyBooking.room.domain.Property;
import com.MyBooking.room.repository.PropertyRepository;
import org.junit.jupiter.api.BeforeEach;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * P4-W2-T01: Verifies DB-backed multi-property tenancy resolution, cross-property BOLA
 * denial in {@link HotelSecurityEvaluator}, and UUIDv7 {@code /api/properties} RBAC.
 */
@SpringBootTest(classes = HotelManagementApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class MultiPropertyTenancySecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PropertyRepository propertyRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EmployeeRepository employeeRepository;

    @Autowired
    private EmployeePropertyAssignmentRepository assignmentRepository;

    @Autowired
    private EmployeeAssignmentPort employeeAssignmentPort;

    @Autowired
    private TenantContextResolver tenantContextResolver;

    @Autowired
    private HotelSecurityEvaluator hotelSecurityEvaluator;

    private Property property1;
    private Property property2;
    private User adminUser;
    private User staffProp1User;
    private User staffUnassignedUser;
    private User clientUser;

    @BeforeEach
    void setUp() {
        property1 = propertyRepository.saveAndFlush(new Property(
                "OVLK-P1", "Overlook Paris", "Overlook Collection", "Europe/Paris", "EUR", "1 Place Vendome", "FR"));
        property2 = propertyRepository.saveAndFlush(new Property(
                "OVLK-P2", "Overlook Alps", "Overlook Collection", "Europe/Zurich", "CHF", "10 Alpine Rd", "CH"));

        adminUser = userRepository.saveAndFlush(new User(
                "Admin", "Global", "admin.multiprop@test.local", null,
                "+33600000010", "HQ", LocalDate.of(1985, 1, 1), Role.ADMIN));
        staffProp1User = userRepository.saveAndFlush(new User(
                "Staff", "Paris", "staff.p1@test.local", null,
                "+33600000011", "Paris", LocalDate.of(1990, 2, 2), Role.EMPLOYEE));
        staffUnassignedUser = userRepository.saveAndFlush(new User(
                "Staff", "Unassigned", "staff.none@test.local", null,
                "+33600000012", "Lyon", LocalDate.of(1991, 3, 3), Role.EMPLOYEE));
        clientUser = userRepository.saveAndFlush(new User(
                "Guest", "Client", "client.multiprop@test.local", null,
                "+33600000013", "Nice", LocalDate.of(1992, 4, 4), Role.CLIENT));

        Employee emp1 = new Employee();
        emp1.setUser(staffProp1User);
        emp1.setDepartment(Department.FRONT_DESK);
        emp1.setJobTitle("Receptionist");
        emp1.setStatus(EmployeeStatus.ACTIVE);
        employeeRepository.saveAndFlush(emp1);

        Employee emp2 = new Employee();
        emp2.setUser(staffUnassignedUser);
        emp2.setDepartment(Department.HOUSEKEEPING);
        emp2.setJobTitle("Housekeeper");
        emp2.setStatus(EmployeeStatus.ACTIVE);
        employeeRepository.saveAndFlush(emp2);

        // Assign staffProp1User ONLY to Property 1
        employeeAssignmentPort.assignUserToProperty(staffProp1User.getId(), property1.getId(), true);
    }

    private Authentication authFor(User user, Department dept, boolean activeEmp) {
        Set<Long> assignedProps = tenantContextResolver.resolveAssignedPropertyIds(user);
        UserPrincipal principal = new UserPrincipal(
                user.getId(),
                user.getPublicId(),
                user.getEmail(),
                user.getRole(),
                dept,
                activeEmp,
                assignedProps,
                true
        );
        return new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
    }

    @Test
    @DisplayName("P4-W2-T01: Staff assigned to Property 1 can access Property 1 and is DENIED (false) on Property 2")
    void staffAssignedToProperty1_ShouldBeDeniedOnProperty2() {
        Authentication staffAuth = authFor(staffProp1User, Department.FRONT_DESK, true);

        assertThat(hotelSecurityEvaluator.hasPropertyAccess(staffAuth, property1.getId())).isTrue();
        assertThat(hotelSecurityEvaluator.hasPropertyAccess(staffAuth, property2.getId())).isFalse();
    }

    @Test
    @DisplayName("P4-W2-T01: Unassigned staff fails closed in multi-property deployment")
    void unassignedStaff_ShouldFailClosedInMultiPropertyDeployment() {
        Authentication unassignedAuth = authFor(staffUnassignedUser, Department.HOUSEKEEPING, true);

        assertThat(hotelSecurityEvaluator.hasPropertyAccess(unassignedAuth, property1.getId())).isFalse();
        assertThat(hotelSecurityEvaluator.hasPropertyAccess(unassignedAuth, property2.getId())).isFalse();
    }

    @Test
    @DisplayName("P4-W2-T01: ADMIN resolves all active properties; CLIENT resolves empty assigned property set")
    void adminResolvesAllActiveProperties_AndClientResolvesEmptySet() {
        Authentication adminAuth = authFor(adminUser, Department.ALL, true);

        assertThat(hotelSecurityEvaluator.hasPropertyAccess(adminAuth, property1.getId())).isTrue();
        assertThat(hotelSecurityEvaluator.hasPropertyAccess(adminAuth, property2.getId())).isTrue();
        assertThat(tenantContextResolver.resolveAssignedPropertyIds(clientUser)).isEmpty();
    }

    @Test
    @DisplayName("P4-W2-T01: GET /api/properties is public and exposes UUIDv7 publicId without internal Long id")
    void getActiveProperties_ShouldBePublicAndExposeUuidV7Only() throws Exception {
        mockMvc.perform(get("/api/properties"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].publicId").isString())
                .andExpect(jsonPath("$[0].code").isString())
                .andExpect(jsonPath("$[0].id").doesNotExist());
    }

    @Test
    @DisplayName("P4-W2-T01: POST /api/properties and /assignments enforce ADMIN-only RBAC")
    void createPropertyAndAssignStaff_ShouldEnforceAdminOnlyRbac() throws Exception {
        String createPayload = """
                {
                  "code": "OVLK-NYC",
                  "name": "Overlook Manhattan",
                  "brand": "Overlook Collection",
                  "timezone": "America/New_York",
                  "currency": "USD",
                  "address": "5th Avenue, New York",
                  "countryCode": "US"
                }
                """;

        // Anonymous -> 401
        mockMvc.perform(post("/api/properties")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isUnauthorized());

        // EMPLOYEE -> 403
        mockMvc.perform(post("/api/properties")
                        .with(authentication(authFor(staffProp1User, Department.FRONT_DESK, true)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isForbidden());

        // CLIENT -> 403
        mockMvc.perform(post("/api/properties")
                        .with(authentication(authFor(clientUser, null, false)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isForbidden());

        // ADMIN -> 201 Created with UUIDv7 publicId and no Long id
        mockMvc.perform(post("/api/properties")
                        .with(authentication(authFor(adminUser, Department.ALL, true)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.publicId").isString())
                .andExpect(jsonPath("$.code").value("OVLK-NYC"))
                .andExpect(jsonPath("$.id").doesNotExist());

        // ADMIN assigns staffProp1User to Property 2 -> 201 Created, then Property 2 access is granted
        String assignPayload = "{\"userPublicId\":\"" + staffProp1User.getPublicId() + "\",\"primaryAssignment\":false}";
        mockMvc.perform(post("/api/properties/" + property2.getPublicId() + "/assignments")
                        .with(authentication(authFor(adminUser, Department.ALL, true)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(assignPayload))
                .andExpect(status().isCreated());

        assertThat(assignmentRepository.existsByUserIdAndPropertyId(staffProp1User.getId(), property2.getId())).isTrue();
        Authentication refreshedStaffAuth = authFor(staffProp1User, Department.FRONT_DESK, true);
        assertThat(hotelSecurityEvaluator.hasPropertyAccess(refreshedStaffAuth, property2.getId())).isTrue();
    }

    @Test
    @DisplayName("P4-W4-T01: GET /api/properties/mine returns only authorized properties per role and denies CLIENT/anonymous")
    void getMyProperties_ShouldReturnOnlyAuthorizedPropertiesAndEnforceAuth() throws Exception {
        // Anonymous -> 401
        mockMvc.perform(get("/api/properties/mine"))
                .andExpect(status().isUnauthorized());

        // CLIENT -> 403
        mockMvc.perform(get("/api/properties/mine")
                        .with(authentication(authFor(clientUser, null, false))))
                .andExpect(status().isForbidden());

        // Unassigned staff -> 200 with empty list
        mockMvc.perform(get("/api/properties/mine")
                        .with(authentication(authFor(staffUnassignedUser, Department.HOUSEKEEPING, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // Property-1 staff -> 200 containing strictly property1 (no property2 leak, no Long id)
        mockMvc.perform(get("/api/properties/mine")
                        .with(authentication(authFor(staffProp1User, Department.FRONT_DESK, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].publicId").value(property1.getPublicId().toString()))
                .andExpect(jsonPath("$[0].id").doesNotExist());

        // ADMIN -> 200 containing both property1 and property2
        mockMvc.perform(get("/api/properties/mine")
                        .with(authentication(authFor(adminUser, Department.ALL, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].publicId", org.hamcrest.Matchers.hasItems(
                        property1.getPublicId().toString(),
                        property2.getPublicId().toString())));
    }
}
