package com.MyBooking.room.controller;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.common.security.UserPrincipal;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.hotel_management.HotelManagementApplication;
import com.MyBooking.installation.domain.Installation;
import com.MyBooking.installation.domain.InstallationType;
import com.MyBooking.installation.repository.InstallationRepository;
import com.MyBooking.room.domain.Property;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.RoomType;
import com.MyBooking.room.repository.PropertyRepository;
import com.MyBooking.room.repository.RoomRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * IDP-T08: RoomController and InstallationController UUIDv7 contract,
 * raw-entity elimination (Discrepancy D-05), mass-assignment defense (API3:2023),
 * active-employee / single-property guards, and numeric-ID 400 rejection.
 */
@SpringBootTest(classes = HotelManagementApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RoomAndInstallationControllerSecurityTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private RoomRepository roomRepository;
    @Autowired private PropertyRepository propertyRepository;
    @Autowired private InstallationRepository installationRepository;
    @Autowired private UserRepository userRepository;

    @Test
    @DisplayName("IDP-T08: Room endpoints expose UUIDv7 publicId with zero internal id/version and reject numeric IDs")
    void roomEndpoints_ShouldExposeUuidV7AndRejectNumericIds() throws Exception {
        User client = saveUser("room-client-" + UUID.randomUUID() + "@test.com", Role.CLIENT);
        User admin = saveUser("room-admin-" + UUID.randomUUID() + "@test.com", Role.ADMIN);
        Authentication clientAuth = authFor(client, null, false, Set.of());
        Authentication adminAuth = authFor(admin, Department.MANAGEMENT, false, Set.of(1L));

        Room room = saveRoom("R-" + UUID.randomUUID().toString().substring(0, 6));

        // Numeric ID rejected with 400
        mockMvc.perform(get("/api/rooms/1").with(authentication(clientAuth)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("Invalid UUID format for parameter 'roomPublicId'"));

        // Unknown UUID returns uniform 404
        mockMvc.perform(get("/api/rooms/" + UUID.randomUUID()).with(authentication(clientAuth)))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("Resource not found"));

        // GET room by UUIDv7 exposes publicId, zero id/version
        MvcResult getResult = mockMvc.perform(get("/api/rooms/" + room.getPublicId()).with(authentication(clientAuth)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.publicId").value(room.getPublicId().toString()))
            .andReturn();
        JsonNode roomJson = objectMapper.readTree(getResult.getResponse().getContentAsString());
        assertThat(roomJson.has("id")).isFalse();
        assertThat(roomJson.has("version")).isFalse();

        // Availability endpoint uses roomPublicId
        MvcResult availResult = mockMvc.perform(get("/api/rooms/" + room.getPublicId() + "/availability")
                .with(authentication(clientAuth)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.roomPublicId").value(room.getPublicId().toString()))
            .andReturn();
        assertThat(objectMapper.readTree(availResult.getResponse().getContentAsString()).has("roomId")).isFalse();

        // Client cannot mutate rooms (403)
        String updatePayload = """
            {
              "id": 99999,
              "publicId": "%s",
              "version": 77,
              "number": "%s",
              "roomType": "DELUXE",
              "capacity": 3,
              "price": 240.00,
              "currency": "EUR",
              "description": "Updated Deluxe Room",
              "status": "AVAILABLE"
            }
            """.formatted(UUID.randomUUID(), room.getNumber());

        mockMvc.perform(put("/api/rooms/" + room.getPublicId())
                .with(authentication(clientAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(updatePayload))
            .andExpect(status().isForbidden());

        // Admin update ignores injected id/publicId/version
        UUID originalPublicId = room.getPublicId();
        MvcResult putResult = mockMvc.perform(put("/api/rooms/" + originalPublicId)
                .with(authentication(adminAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(updatePayload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.publicId").value(originalPublicId.toString()))
            .andExpect(jsonPath("$.roomType").value("DELUXE"))
            .andReturn();

        JsonNode updatedJson = objectMapper.readTree(putResult.getResponse().getContentAsString());
        assertThat(updatedJson.has("id")).isFalse();
        assertThat(updatedJson.has("version")).isFalse();

        Room reloaded = roomRepository.findByPublicId(originalPublicId).orElseThrow();
        assertThat(reloaded.getPublicId()).isEqualTo(originalPublicId);
        assertThat(reloaded.getRoomType()).isEqualTo(RoomType.DELUXE);

        // Admin delete by UUIDv7
        mockMvc.perform(delete("/api/rooms/" + originalPublicId).with(authentication(adminAuth)))
            .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("IDP-T08: Employee room status endpoints enforce activeEmployee and single-property scope")
    void employeeRoomEndpoints_ShouldEnforceActiveEmployeeAndPropertyScope() throws Exception {
        User employee = saveUser("room-emp-" + UUID.randomUUID() + "@test.com", Role.EMPLOYEE);
        Room room = saveRoom("E-" + UUID.randomUUID().toString().substring(0, 6));

        Authentication inactiveEmpAuth = authFor(employee, Department.HOUSEKEEPING, false, Set.of(1L));
        Authentication wrongPropEmpAuth = authFor(employee, Department.HOUSEKEEPING, true, Set.of());
        Authentication activeEmpAuth = authFor(employee, Department.HOUSEKEEPING, true, Set.of(1L));

        String statusPayload = """
            { "newStatus": "OUT_OF_SERVICE" }
            """;

        // INACTIVE employee -> 403
        mockMvc.perform(put("/api/rooms/employee/" + room.getPublicId() + "/status")
                .with(authentication(inactiveEmpAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(statusPayload))
            .andExpect(status().isForbidden());

        // Employee without default property access -> 403
        mockMvc.perform(put("/api/rooms/employee/" + room.getPublicId() + "/status")
                .with(authentication(wrongPropEmpAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(statusPayload))
            .andExpect(status().isForbidden());

        // Active employee with property access -> 200 OK without internal id
        MvcResult okResult = mockMvc.perform(put("/api/rooms/employee/" + room.getPublicId() + "/status")
                .with(authentication(activeEmpAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(statusPayload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.publicId").value(room.getPublicId().toString()))
            .andExpect(jsonPath("$.status").value("OUT_OF_SERVICE"))
            .andReturn();

        assertThat(objectMapper.readTree(okResult.getResponse().getContentAsString()).has("id")).isFalse();
    }

    @Test
    @DisplayName("IDP-T08: Installation endpoints expose UUIDv7 publicId with zero internal id and reject numeric IDs")
    void installationEndpoints_ShouldExposeUuidV7AndRejectNumericIds() throws Exception {
        User client = saveUser("inst-client-" + UUID.randomUUID() + "@test.com", Role.CLIENT);
        Authentication clientAuth = authFor(client, null, false, Set.of());

        Installation inst = new Installation(
            "Overlook Spa " + UUID.randomUUID().toString().substring(0, 6),
            InstallationType.SPA_ROOM,
            12,
            new BigDecimal("85.00"),
            "EUR"
        );
        inst.setDescription("Thermal spa room");
        inst = installationRepository.saveAndFlush(inst);

        // Numeric ID rejected with 400
        mockMvc.perform(get("/api/installations/1").with(authentication(clientAuth)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("Invalid UUID format for parameter 'installationPublicId'"));

        // Unknown UUID returns uniform 404
        mockMvc.perform(get("/api/installations/" + UUID.randomUUID()).with(authentication(clientAuth)))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("Resource not found"));

        // GET by UUIDv7 returns publicId, zero internal id
        MvcResult getResult = mockMvc.perform(get("/api/installations/" + inst.getPublicId())
                .with(authentication(clientAuth)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.publicId").value(inst.getPublicId().toString()))
            .andExpect(jsonPath("$.name").value(inst.getName()))
            .andReturn();
        assertThat(objectMapper.readTree(getResult.getResponse().getContentAsString()).has("id")).isFalse();

        // GET all returns list with publicId, zero internal id
        MvcResult listResult = mockMvc.perform(get("/api/installations").with(authentication(clientAuth)))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode listJson = objectMapper.readTree(listResult.getResponse().getContentAsString());
        assertThat(listJson.isArray()).isTrue();
        assertThat(listJson.size()).isGreaterThanOrEqualTo(1);
        assertThat(listJson.get(0).has("id")).isFalse();
        assertThat(listJson.get(0).has("publicId")).isTrue();
    }

    @Test
    @DisplayName("P4-W4-T01: Multi-property room hierarchy allows same room number across properties, returns 409 on same-property duplicate, and enforces cross-property 403 BOLA")
    void multiPropertyRoomHierarchy_ShouldAllowSameNumberAcrossPropertiesAndBlockCrossPropertyBola() throws Exception {
        Property prop1 = propertyRepository.findByCodeIgnoreCase("OVLK-01").orElseGet(() ->
            propertyRepository.saveAndFlush(new Property(
                "OVLK-01", "Overlook Flagship", "Overlook Collection", "Europe/Paris", "EUR",
                "1 Place Vendome", "FR"
            ))
        );
        String p2Code = "OVLK-" + UUID.randomUUID().toString().substring(0, 4).toUpperCase();
        Property prop2 = propertyRepository.saveAndFlush(new Property(
            p2Code, "Overlook Alpine Annex", "Overlook Collection", "Europe/Zurich", "CHF",
            "42 Summit Ridge", "CH"
        ));

        User superAdmin = saveUser("super-" + UUID.randomUUID() + "@test.com", Role.SUPER_ADMIN);
        User pmProp1 = saveUser("pm1-" + UUID.randomUUID() + "@test.com", Role.PROPERTY_MANAGER);
        User hkProp1 = saveUser("hk1-" + UUID.randomUUID() + "@test.com", Role.HOUSEKEEPING);

        Authentication superAdminAuth = authFor(superAdmin, Department.MANAGEMENT, true, Set.of(prop1.getId(), prop2.getId()));
        Authentication pm1Auth = authFor(pmProp1, Department.MANAGEMENT, true, Set.of(prop1.getId()));
        Authentication hk1Auth = authFor(hkProp1, Department.HOUSEKEEPING, true, Set.of(prop1.getId()));

        String sharedNumber = "H-" + UUID.randomUUID().toString().substring(0, 4).toUpperCase();

        // 1. Create room in Property 1 -> 201 Created
        String createProp1 = """
            {
              "propertyPublicId": "%s",
              "number": "%s",
              "roomType": "DELUXE",
              "capacity": 2,
              "price": 240.00,
              "currency": "EUR",
              "description": "Flagship deluxe suite",
              "building": "Main Lodge",
              "wing": "West",
              "floor": 2,
              "areaSqm": 44.50,
              "bedConfiguration": "1 King Bed"
            }
            """.formatted(prop1.getPublicId(), sharedNumber);

        MvcResult r1 = mockMvc.perform(post("/api/rooms")
                .with(authentication(superAdminAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(createProp1))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.propertyPublicId").value(prop1.getPublicId().toString()))
            .andExpect(jsonPath("$.building").value("Main Lodge"))
            .andExpect(jsonPath("$.floor").value(2))
            .andExpect(jsonPath("$.areaSqm").value(44.5))
            .andExpect(jsonPath("$.bedConfiguration").value("1 King Bed"))
            .andReturn();
        JsonNode r1Json = objectMapper.readTree(r1.getResponse().getContentAsString());
        assertThat(r1Json.has("id")).isFalse();
        assertThat(r1Json.has("propertyId")).isFalse();

        // 2. Duplicate room number in Property 1 -> 409 Conflict
        mockMvc.perform(post("/api/rooms")
                .with(authentication(superAdminAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(createProp1))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.status").value(409));

        // 3. Same room number in Property 2 -> 201 Created
        String createProp2 = """
            {
              "propertyPublicId": "%s",
              "number": "%s",
              "roomType": "FAMILY",
              "capacity": 4,
              "price": 490.00,
              "currency": "CHF",
              "description": "Annex family suite",
              "building": "Alpine Annex",
              "wing": "North",
              "floor": 3,
              "areaSqm": 72.00,
              "bedConfiguration": "1 King · 2 Twins"
            }
            """.formatted(prop2.getPublicId(), sharedNumber);

        MvcResult r2 = mockMvc.perform(post("/api/rooms")
                .with(authentication(superAdminAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(createProp2))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.propertyPublicId").value(prop2.getPublicId().toString()))
            .andExpect(jsonPath("$.building").value("Alpine Annex"))
            .andExpect(jsonPath("$.floor").value(3))
            .andReturn();
        UUID room2PublicId = UUID.fromString(objectMapper.readTree(r2.getResponse().getContentAsString()).get("publicId").asText());

        // 4. Cross-property BOLA: Property 1 manager/housekeeping MUST get 403 on Property 2 operations
        mockMvc.perform(post("/api/rooms")
                .with(authentication(pm1Auth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(createProp2.replace(sharedNumber, sharedNumber + "X")))
            .andExpect(status().isForbidden());

        String updateProp2Payload = """
            {
              "number": "%s",
              "roomType": "FAMILY",
              "capacity": 4,
              "price": 510.00,
              "currency": "CHF",
              "description": "Attempted cross-property edit",
              "status": "AVAILABLE",
              "building": "Alpine Annex",
              "floor": 3
            }
            """.formatted(sharedNumber);

        mockMvc.perform(put("/api/rooms/" + room2PublicId)
                .with(authentication(pm1Auth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(updateProp2Payload))
            .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/rooms/" + room2PublicId)
                .with(authentication(pm1Auth)))
            .andExpect(status().isForbidden());

        mockMvc.perform(put("/api/rooms/employee/" + room2PublicId + "/status")
                .with(authentication(hk1Auth))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newStatus\":\"OUT_OF_SERVICE\"}"))
            .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/rooms/employee/search")
                .param("propertyPublicId", prop2.getPublicId().toString())
                .with(authentication(pm1Auth)))
            .andExpect(status().isForbidden());

        // 5. Public GET /api/rooms filters accurately by propertyPublicId, building, and floor
        mockMvc.perform(get("/api/rooms")
                .param("propertyPublicId", prop2.getPublicId().toString())
                .param("building", "alpine annex")
                .param("floor", "3"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalElements").value(1))
            .andExpect(jsonPath("$.content[0].publicId").value(room2PublicId.toString()))
            .andExpect(jsonPath("$.content[0].propertyCode").value(p2Code));

        // 6. Adversarial regression: trimmed room number collides with existing room (409 Conflict)
        mockMvc.perform(post("/api/rooms")
                .with(authentication(superAdminAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(createProp1.replace("\"" + sharedNumber + "\"", "\" " + sharedNumber + " \"")))
            .andExpect(status().isConflict());

        // 7. Adversarial regression: half-specified date range rejected with 400 Bad Request
        mockMvc.perform(get("/api/rooms")
                .param("checkIn", LocalDate.now().plusDays(2).toString()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("Both checkIn and checkOut dates must be provided together"));

        // 7b. Adversarial regression: half-specified date range on /availability rejected with 400 Bad Request
        mockMvc.perform(get("/api/rooms/" + room2PublicId + "/availability")
                .param("checkIn", LocalDate.now().plusDays(2).toString()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("Both checkIn and checkOut dates must be provided together"));

        // 7c. Adversarial regression: areaSqm exceeding NUMERIC(6,2) rejected with 400 Bad Request (never 500)
        String overflowAreaPayload = createProp1
            .replace("\"" + sharedNumber + "\"", "\"" + sharedNumber + "A\"")
            .replace("44.50", "100000");
        mockMvc.perform(post("/api/rooms")
                .with(authentication(superAdminAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(overflowAreaPayload))
            .andExpect(status().isBadRequest());

        // 8. Adversarial regression: multi-property PROPERTY_MANAGER omitting propertyPublicId -> 400
        User multiPm = saveUser("multipm-" + UUID.randomUUID() + "@test.com", Role.PROPERTY_MANAGER);
        Authentication multiPmAuth = authFor(multiPm, Department.MANAGEMENT, true, Set.of(prop1.getId(), prop2.getId()));
        String missingPropPayload = """
            {
              "number": "%s",
              "roomType": "DOUBLE",
              "capacity": 2,
              "price": 210.00,
              "currency": "EUR",
              "description": "Missing propertyPublicId"
            }
            """.formatted("M-" + UUID.randomUUID().toString().substring(0, 4).toUpperCase());
        mockMvc.perform(post("/api/rooms")
                .with(authentication(multiPmAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(missingPropPayload))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("propertyPublicId is required when managing multiple properties"));

        // 9. Adversarial regression: legacy PUT omitting hierarchy fields preserves existing values
        String legacyUpdatePayload = """
            {
              "number": "%s",
              "roomType": "FAMILY",
              "capacity": 4,
              "price": 505.00,
              "currency": "CHF",
              "description": "Legacy partial payload",
              "status": "AVAILABLE"
            }
            """.formatted(sharedNumber);
        mockMvc.perform(put("/api/rooms/" + room2PublicId)
                .with(authentication(superAdminAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(legacyUpdatePayload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.building").value("Alpine Annex"))
            .andExpect(jsonPath("$.wing").value("North"))
            .andExpect(jsonPath("$.floor").value(3))
            .andExpect(jsonPath("$.areaSqm").value(72.0))
            .andExpect(jsonPath("$.bedConfiguration").value("1 King · 2 Twins"));

        // 10. Adversarial regression: explicit null clears only provided hierarchy fields
        String explicitClearPayload = """
            {
              "number": "%s",
              "roomType": "FAMILY",
              "capacity": 4,
              "price": 505.00,
              "currency": "CHF",
              "description": "Explicit clear wing and floor",
              "status": "AVAILABLE",
              "wing": null,
              "floor": null
            }
            """.formatted(sharedNumber);
        mockMvc.perform(put("/api/rooms/" + room2PublicId)
                .with(authentication(superAdminAuth))
                .contentType(MediaType.APPLICATION_JSON)
                .content(explicitClearPayload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.building").value("Alpine Annex"))
            .andExpect(jsonPath("$.wing").doesNotExist())
            .andExpect(jsonPath("$.floor").doesNotExist())
            .andExpect(jsonPath("$.areaSqm").value(72.0));
    }

    private Room saveRoom(String number) {
        Room room = new Room();
        room.setNumber(number);
        room.setRoomType(RoomType.DOUBLE);
        room.setCapacity(2);
        room.setPrice(new BigDecimal("180.00"));
        room.setCurrency("EUR");
        room.setStatus(RoomStatus.AVAILABLE);
        room.setDescription("Classic mountain view room");
        return roomRepository.saveAndFlush(room);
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
