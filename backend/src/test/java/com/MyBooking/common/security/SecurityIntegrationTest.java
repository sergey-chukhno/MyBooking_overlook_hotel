package com.MyBooking.common.security;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.employee.domain.Employee;
import com.MyBooking.employee.domain.EmployeeStatus;
import com.MyBooking.employee.repository.EmployeeRepository;
import com.MyBooking.employee.service.EmployeeService;
import com.MyBooking.feedback.service.FeedbackService;
import com.MyBooking.hotel_management.HotelManagementApplication;
import com.MyBooking.loyalty.repository.LoyaltyAccountRepository;
import com.MyBooking.reservation.service.ReservationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.startsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(classes = HotelManagementApplication.class)
@Import(TestSecurityConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SecurityIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EmployeeRepository employeeRepository;

    @Autowired
    private LoyaltyAccountRepository loyaltyAccountRepository;

    @MockitoBean
    private EmployeeService employeeService;

    @MockitoBean
    private ReservationService reservationService;

    @MockitoBean
    private FeedbackService feedbackService;

    private User mappedClient;
    private User mappedEmployeeUser;
    private Employee mappedEmployee;
    private User mappedAdmin;

    @Autowired
    private org.springframework.transaction.support.TransactionTemplate transactionTemplate;

    @BeforeEach
    void setUpMappedIdentities() {
        transactionTemplate.executeWithoutResult(status -> {
            mappedClient = ensureMappedUser("sub-client-1", "bob@hotel.com", Role.CLIENT, true);
            mappedEmployeeUser = ensureMappedUser("sub-emp-1", "alice@hotel.com", Role.EMPLOYEE, true);
            mappedEmployee = employeeRepository.findByUserId(mappedEmployeeUser.getId())
                    .orElseGet(() -> employeeRepository.saveAndFlush(
                            new Employee(mappedEmployeeUser, EmployeeStatus.ACTIVE, "Front Desk", Department.FRONT_DESK)));
            mappedAdmin = ensureMappedUser("sub-admin-1", "admin@hotel.com", Role.ADMIN, true);
        });
    }

    private User ensureMappedUser(String subject, String email, Role role, boolean enabled) {
        return userRepository.findByExternalIssuerAndExternalSubject(TestSecurityConfig.TEST_ISSUER, subject)
                .map(existing -> {
                    existing.setEnabled(enabled);
                    return userRepository.saveAndFlush(existing);
                })
                .orElseGet(() -> {
                    User u = new User("Test", role.name(), email, null,
                            "+33612345678", "10 Hotel Street", LocalDate.of(1990, 1, 1), role);
                    u.setExternalIssuer(TestSecurityConfig.TEST_ISSUER);
                    u.setExternalSubject(subject);
                    u.setEmailVerified(true);
                    u.setEnabled(enabled);
                    return userRepository.saveAndFlush(u);
                });
    }

    private String tokenFor(String subject, String email, String role) {
        Instant now = Instant.now();
        return TestSecurityConfig.signAccessToken(
                TestSecurityConfig.getTestRsaKey(),
                TestSecurityConfig.TEST_ISSUER,
                List.of(TestSecurityConfig.TEST_AUDIENCE),
                TestSecurityConfig.TEST_AZP,
                subject,
                null,
                email,
                true,
                List.of(role.startsWith("ROLE_") ? role : "ROLE_" + role, "default-roles-mybooking"),
                now,
                now.plusSeconds(300)
        );
    }

    @Nested
    @DisplayName("1. Authentication & Token Validity Tests (IDP-T06)")
    class AuthenticationTests {

        @Test
        @DisplayName("Unauthenticated request to protected endpoint returns 401 with WWW-Authenticate: Bearer")
        void unauthenticatedRequest_ShouldReturn401() throws Exception {
            mockMvc.perform(get("/api/employee/profile"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, startsWith("Bearer")));
        }

        @Test
        @DisplayName("Unauthenticated request to method-protected endpoint returns 401")
        void unauthenticatedRequestToMethodProtectedEndpoint_ShouldReturn401() throws Exception {
            mockMvc.perform(get("/api/rooms/employee/search"))
                    .andExpect(status().isUnauthorized());
        }

        @Test
        @DisplayName("Anonymous GUEST can read public room, event, and installation catalogs while mutations stay 401")
        void anonymousPublicCatalogReadsAllowed_WhileMutationsRejected() throws Exception {
            mockMvc.perform(get("/api/rooms"))
                    .andExpect(status().isOk());
            mockMvc.perform(get("/api/events"))
                    .andExpect(status().isOk());
            mockMvc.perform(get("/api/installations"))
                    .andExpect(status().isOk());

            mockMvc.perform(post("/api/rooms")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"number\":\"999\",\"roomType\":\"SINGLE\",\"price\":100,\"currency\":\"USD\",\"capacity\":1}"))
                    .andExpect(status().isUnauthorized());
        }

        @Test
        @DisplayName("Tampered RS256 token signature returns 401 invalid_token")
        void tamperedTokenSignature_ShouldReturn401() throws Exception {
            String validToken = tokenFor("sub-client-1", "bob@hotel.com", "CLIENT");
            String tamperedToken = validToken.substring(0, validToken.length() - 6) + "XXXXXX";

            mockMvc.perform(get("/api/employee/profile")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + tamperedToken))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, containsString("invalid_token")));
        }

        @Test
        @DisplayName("Expired RS256 token returns 401 invalid_token")
        void expiredToken_ShouldReturn401() throws Exception {
            Instant now = Instant.now();
            String expiredToken = TestSecurityConfig.signAccessToken(
                    TestSecurityConfig.getTestRsaKey(),
                    TestSecurityConfig.TEST_ISSUER,
                    List.of(TestSecurityConfig.TEST_AUDIENCE),
                    TestSecurityConfig.TEST_AZP,
                    "sub-client-1",
                    null,
                    "bob@hotel.com",
                    true,
                    List.of("ROLE_CLIENT"),
                    now.minusSeconds(400),
                    now.minusSeconds(100)
            );

            mockMvc.perform(get("/api/employee/profile")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + expiredToken))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, containsString("invalid_token")));
        }

        @Test
        @DisplayName("Malformed token string returns 401 invalid_token")
        void malformedToken_ShouldReturn401() throws Exception {
            mockMvc.perform(get("/api/employee/profile")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer completely-not-a-jwt-token"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, containsString("invalid_token")));
        }
    }

    @Nested
    @DisplayName("2. Role-Based Access Control & Zero-Trust Identity Resolution (IDP-T07)")
    class AuthorizationAndIdentityTests {

        @Test
        @DisplayName("Cross-role: CLIENT token accessing EMPLOYEE endpoint returns 403 insufficient_scope")
        void clientAccessToEmployeeEndpoint_ShouldReturn403() throws Exception {
            String clientToken = tokenFor("sub-client-1", "bob@hotel.com", "CLIENT");

            mockMvc.perform(get("/api/employee/profile")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + clientToken))
                    .andExpect(status().isForbidden())
                    .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, containsString("insufficient_scope")));
        }

        @Test
        @DisplayName("Cross-role: EMPLOYEE token accessing ADMIN endpoint returns 403 insufficient_scope")
        void employeeAccessToAdminEndpoint_ShouldReturn403() throws Exception {
            String employeeToken = tokenFor("sub-emp-1", "alice@hotel.com", "EMPLOYEE");

            mockMvc.perform(get("/api/admin/reservations")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + employeeToken))
                    .andExpect(status().isForbidden())
                    .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, containsString("insufficient_scope")));
        }

        @Test
        @DisplayName("Cross-role: CLIENT token accessing ADMIN endpoint returns 403 insufficient_scope")
        void clientAccessToAdminEndpoint_ShouldReturn403() throws Exception {
            String clientToken = tokenFor("sub-client-1", "bob@hotel.com", "CLIENT");

            mockMvc.perform(get("/api/admin/reservations")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + clientToken))
                    .andExpect(status().isForbidden())
                    .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, containsString("insufficient_scope")));
        }

        @Test
        @DisplayName("Case 2 JIT: Brand-new verified CLIENT provisions app_user + loyalty_account and returns /api/auth/me with UUIDv7 publicId")
        void jitClientProvisioningAndAuthMeEndpoint_ShouldSucceed() throws Exception {
            String uniqueSub = "jit-sub-" + UUID.randomUUID();
            String uniqueEmail = "jit-" + UUID.randomUUID().toString().substring(0, 8) + "@mybooking.local";
            String jitToken = tokenFor(uniqueSub, uniqueEmail, "CLIENT");

            mockMvc.perform(get("/api/auth/me")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + jitToken))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.email").value(uniqueEmail))
                    .andExpect(jsonPath("$.role").value("CLIENT"))
                    .andExpect(jsonPath("$.enabled").value(true))
                    .andExpect(jsonPath("$.publicId").isNotEmpty());

            User provisioned = userRepository.findByExternalIssuerAndExternalSubject(
                    TestSecurityConfig.TEST_ISSUER, uniqueSub).orElseThrow();
            assertThat(provisioned.getPassword()).isNull();
            assertThat(provisioned.getPublicId().version()).isEqualTo(7);
            assertThat(loyaltyAccountRepository.findByUserId(provisioned.getId())).isPresent();
        }

        @Test
        @DisplayName("Case 3 (T-01): Unmapped (iss, sub) colliding with existing unlinked email fails closed (403)")
        void unmappedEmailCollision_ShouldFailClosed403() throws Exception {
            String legacyEmail = "legacy-" + UUID.randomUUID().toString().substring(0, 8) + "@hotel.com";
            User legacyUser = new User("Legacy", "Victim", legacyEmail, "legacyEncodedPwd",
                    "+33600000099", "99 Legacy Ave", LocalDate.of(1985, 1, 1), Role.ADMIN);
            userRepository.saveAndFlush(legacyUser);

            String attackerToken = tokenFor("attacker-sub-" + UUID.randomUUID(), legacyEmail, "CLIENT");
            mockMvc.perform(get("/api/auth/me")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + attackerToken))
                    .andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("Disabled user holding unexpired RS256 token is blocked immediately (403)")
        void disabledUser_ShouldBeBlocked403() throws Exception {
            ensureMappedUser("sub-disabled-1", "disabled@hotel.com", Role.CLIENT, false);
            String token = tokenFor("sub-disabled-1", "disabled@hotel.com", "CLIENT");

            mockMvc.perform(get("/api/auth/me")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("Legacy local password endpoints (/login, /register, /change-password, /reset-password) are permanently retired")
        void legacyPasswordEndpoints_ShouldBeRetired() throws Exception {
            mockMvc.perform(post("/api/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"a@b.com\",\"password\":\"Password123!\"}"))
                    .andExpect(status().is4xxClientError());

            mockMvc.perform(post("/api/auth/register")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"a@b.com\",\"password\":\"Password123!\"}"))
                    .andExpect(status().is4xxClientError());

            String adminToken = tokenFor("sub-admin-1", "admin@hotel.com", "ADMIN");
            mockMvc.perform(put("/api/auth/reset-password")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                            .param("email", "a@b.com")
                            .param("newPassword", "Password123!"))
                    .andExpect(status().is4xxClientError());
        }
    }

    @Nested
    @DisplayName("3. Authorized Access Tests")
    class AuthorizedAccessTests {

        @Test
        @DisplayName("Authorized ACTIVE EMPLOYEE accessing employee profile returns 200 OK")
        void authorizedEmployee_ShouldReturn200() throws Exception {
            String employeeToken = tokenFor("sub-emp-1", "alice@hotel.com", "EMPLOYEE");
            when(employeeService.getEmployeeByUserId(mappedEmployeeUser.getId())).thenReturn(mappedEmployee);

            mockMvc.perform(get("/api/employee/profile")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + employeeToken))
                    .andExpect(status().isOk());
        }

        @Test
        @DisplayName("Authorized CLIENT accessing my feedbacks returns 200 OK")
        void authorizedClient_ShouldReturn200() throws Exception {
            String clientToken = tokenFor("sub-client-1", "bob@hotel.com", "CLIENT");

            when(feedbackService.getFeedbacksByUserIdAsDto(eq(mappedClient.getId()), any(Pageable.class)))
                    .thenReturn(new PageImpl<>(List.of()));

            mockMvc.perform(get("/api/feedback/my")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + clientToken))
                    .andExpect(status().isOk());
        }

        @Test
        @DisplayName("Authorized ADMIN accessing reservations returns 200 OK")
        void authorizedAdmin_ShouldReturn200() throws Exception {
            String adminToken = tokenFor("sub-admin-1", "admin@hotel.com", "ADMIN");

            when(reservationService.getAllReservationsAsDto(any(Pageable.class)))
                    .thenReturn(Page.empty());

            mockMvc.perform(get("/api/admin/reservations")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                    .andExpect(status().isOk());
        }
    }

    @Nested
    @DisplayName("4. Public Endpoint Tests")
    class PublicEndpointTests {

        @Test
        @DisplayName("Public health endpoint is accessible without token returning 200 OK")
        void publicHealthEndpoint_ShouldReturn200() throws Exception {
            mockMvc.perform(get("/api/auth/health"))
                    .andExpect(status().isOk())
                    .andExpect(content().string("Auth service is running"));
        }
    }
}
