package com.MyBooking.room.controller;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.common.security.UserPrincipal;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.hotel_management.HotelManagementApplication;
import com.MyBooking.reservation.domain.Reservation;
import com.MyBooking.reservation.domain.ReservationStatus;
import com.MyBooking.reservation.repository.ReservationRepository;
import com.MyBooking.room.domain.*;
import com.MyBooking.room.repository.PropertyRepository;
import com.MyBooking.room.repository.RoomRepository;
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
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * P4-W4-T03 (V19): Integration tests for ABS attributes (AND filter), connecting rooms,
 * virtual suites (graph integrity + disconnect 409 guard), RBAC/BOLA, and live
 * constituent-room <-> virtual-suite availability interlock.
 */
@SpringBootTest(classes = HotelManagementApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RoomMerchandisingIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private PropertyRepository propertyRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private ReservationRepository reservationRepository;
    @Autowired private com.MyBooking.common.port.RoomInventoryPort roomInventoryPort;

    @Test
    @DisplayName("ABS catalog, AND-filtering, RBAC/BOLA, connecting rooms, virtual suite graph & interlock")
    void endToEndAbsConnectionsAndVirtualSuitesInterlock() throws Exception {
        Property prop1 = propertyRepository.saveAndFlush(new Property(
                "T3A-" + UUID.randomUUID().toString().substring(0, 4),
                "Alpine Main", "Overlook Collection", "Europe/Paris", "EUR", "1 Peak Rd", "FR"));
        Property prop2 = propertyRepository.saveAndFlush(new Property(
                "T3B-" + UUID.randomUUID().toString().substring(0, 4),
                "Alpine Annex", "Overlook Collection", "Europe/Paris", "EUR", "2 Peak Rd", "FR"));

        User admin = saveUser("t3-adm-" + UUID.randomUUID() + "@test.com", Role.SUPER_ADMIN);
        User pm1 = saveUser("t3-pm1-" + UUID.randomUUID() + "@test.com", Role.PROPERTY_MANAGER);
        User revMgr = saveUser("t3-rev-" + UUID.randomUUID() + "@test.com", Role.REVENUE_MANAGER);
        User auditor = saveUser("t3-aud-" + UUID.randomUUID() + "@test.com", Role.AUDITOR);
        User client = saveUser("t3-cli-" + UUID.randomUUID() + "@test.com", Role.CLIENT);

        Authentication adminAuth = authFor(admin, Department.MANAGEMENT, true, Set.of(prop1.getId(), prop2.getId()));
        Authentication pm1Auth = authFor(pm1, Department.MANAGEMENT, true, Set.of(prop1.getId()));
        Authentication revAuth = authFor(revMgr, Department.MANAGEMENT, true, Set.of(prop1.getId()));
        Authentication auditorAuth = authFor(auditor, Department.SECURITY, true, Set.of(prop1.getId(), prop2.getId()));

        Room r1 = saveRoom(prop1.getId(), "M1-" + UUID.randomUUID().toString().substring(0, 4));
        Room r2 = saveRoom(prop1.getId(), "M2-" + UUID.randomUUID().toString().substring(0, 4));
        Room r3 = saveRoom(prop2.getId(), "M3-" + UUID.randomUUID().toString().substring(0, 4));

        // 1. Seed ALPINE_VIEW & BALCONY in test DB (Flyway V19 seeds them in PostgreSQL) and verify anonymous GET
        String alpineJson = """
                {"code":"ALPINE_VIEW","name":"Alpine Panorama View","category":"VIEW","supplementPrice":25.00,"currency":"EUR","iconKey":"mountain","active":true}
                """;
        String balconyJson = """
                {"code":"BALCONY","name":"Private Terrace Balcony","category":"OUTDOOR","supplementPrice":30.00,"currency":"EUR","iconKey":"sun","active":true}
                """;
        mockMvc.perform(post("/api/room-attributes").with(authentication(adminAuth))
                        .contentType(MediaType.APPLICATION_JSON).content(alpineJson))
                .andExpect(status().isCreated());
        mockMvc.perform(post("/api/room-attributes").with(authentication(adminAuth))
                        .contentType(MediaType.APPLICATION_JSON).content(balconyJson))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/room-attributes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)));

        // 2. Anonymous, REVENUE_MANAGER, and AUDITOR mutations fail closed (401/403)
        String attrCode = "SAUNA_" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        String createAttrJson = """
                {"code":"%s","name":"Private Sauna","category":"WELLNESS","supplementPrice":45.00,"currency":"EUR","iconKey":"flame","active":true}
                """.formatted(attrCode);

        mockMvc.perform(post("/api/room-attributes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createAttrJson))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/room-attributes")
                        .with(authentication(revAuth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createAttrJson))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/room-attributes")
                        .with(authentication(auditorAuth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createAttrJson))
                .andExpect(status().isForbidden());

        // Chain-wide catalog mutations are SUPER_ADMIN-only (PROPERTY_MANAGER gets 403)
        mockMvc.perform(post("/api/room-attributes")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createAttrJson))
                .andExpect(status().isForbidden());

        // Inactive attribute hidden from anonymous GET ?includeInactive=true, visible to SUPER_ADMIN
        String inactiveCode = "INACT_" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        String inactiveAttrJson = """
                {"code":"%s","name":"Draft Attribute","category":"WORKSPACE","supplementPrice":15.00,"currency":"EUR","active":false}
                """.formatted(inactiveCode);
        MvcResult inactiveRes = mockMvc.perform(post("/api/room-attributes")
                        .with(authentication(adminAuth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(inactiveAttrJson))
                .andExpect(status().isCreated())
                .andReturn();
        UUID inactiveAttrPublicId = UUID.fromString(
                objectMapper.readTree(inactiveRes.getResponse().getContentAsString()).get("publicId").asText());

        mockMvc.perform(get("/api/room-attributes").param("includeInactive", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.code == '" + inactiveCode + "')]").isEmpty());
        mockMvc.perform(get("/api/room-attributes").param("includeInactive", "true")
                        .with(authentication(adminAuth)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.code == '" + inactiveCode + "')]").isNotEmpty());
        mockMvc.perform(delete("/api/room-attributes/" + inactiveAttrPublicId)
                        .with(authentication(pm1Auth)))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/room-attributes/" + inactiveAttrPublicId)
                        .with(authentication(adminAuth)))
                .andExpect(status().isNoContent());

        // 3. SUPER_ADMIN creates custom attribute & assigns attributes to rooms
        MvcResult createdAttrRes = mockMvc.perform(post("/api/room-attributes")
                        .with(authentication(adminAuth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createAttrJson))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value(attrCode))
                .andReturn();
        UUID attrPublicId = UUID.fromString(objectMapper.readTree(createdAttrRes.getResponse().getContentAsString()).get("publicId").asText());

        mockMvc.perform(put("/api/rooms/" + r1.getPublicId() + "/attributes")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"attributeCodes\":[\"ALPINE_VIEW\",\"BALCONY\",\"" + attrCode + "\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3));

        // Overlapping attribute replacement must flush/clear cleanly without PK collision
        mockMvc.perform(put("/api/rooms/" + r1.getPublicId() + "/attributes")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"attributeCodes\":[\"alpine_view\",\"BALCONY\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        mockMvc.perform(put("/api/rooms/" + r2.getPublicId() + "/attributes")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"attributeCodes\":[\"ALPINE_VIEW\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));

        // 4. Multi-attribute AND filter returns strictly rooms holding BOTH ALPINE_VIEW and BALCONY
        MvcResult filterRes = mockMvc.perform(get("/api/rooms")
                        .param("propertyPublicId", prop1.getPublicId().toString())
                        .param("attributes", "ALPINE_VIEW,BALCONY"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode filterContent = objectMapper.readTree(filterRes.getResponse().getContentAsString()).get("content");
        assertThat(filterContent.size()).isEqualTo(1);
        assertThat(filterContent.get(0).get("publicId").asText()).isEqualTo(r1.getPublicId().toString());
        assertThat(filterContent.get(0).has("operationalStatus")).isFalse();

        // 5. Cross-property connection is rejected (400 / 403)
        mockMvc.perform(post("/api/rooms/" + r1.getPublicId() + "/connections")
                        .with(authentication(adminAuth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetRoomPublicId\":\"" + r3.getPublicId() + "\",\"connectionType\":\"INTERIOR_DOOR\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/rooms/" + r1.getPublicId() + "/connections")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetRoomPublicId\":\"" + r3.getPublicId() + "\",\"connectionType\":\"INTERIOR_DOOR\"}"))
                .andExpect(status().isForbidden());

        // 6. Virtual suite with disconnected rooms fails (400)
        String vsCode = "VS_" + UUID.randomUUID().toString().substring(0, 5).toUpperCase();
        String vsBody = """
                {
                  "propertyPublicId": "%s",
                  "code": "%s",
                  "name": "Grand Alpine Connecting Suite",
                  "description": "Two connected deluxe suites",
                  "price": 620.00,
                  "currency": "EUR",
                  "capacity": 4,
                  "active": true,
                  "componentRoomPublicIds": ["%s", "%s"]
                }
                """.formatted(prop1.getPublicId(), vsCode, r1.getPublicId(), r2.getPublicId());

        mockMvc.perform(post("/api/virtual-suites")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(vsBody))
                .andExpect(status().isBadRequest());

        // 7. Connect r1 <-> r2, then create Virtual Suite (201)
        mockMvc.perform(post("/api/rooms/" + r1.getPublicId() + "/connections")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetRoomPublicId\":\"" + r2.getPublicId() + "\",\"connectionType\":\"INTERIOR_DOOR\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.targetRoomPublicId").value(r2.getPublicId().toString()));

        MvcResult vsRes = mockMvc.perform(post("/api/virtual-suites")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(vsBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value(vsCode))
                .andExpect(jsonPath("$.components.length()").value(2))
                .andReturn();
        UUID vsPublicId = UUID.fromString(objectMapper.readTree(vsRes.getResponse().getContentAsString()).get("publicId").asText());

        // 8. Removing connection required by active Virtual Suite returns 409 Conflict
        mockMvc.perform(delete("/api/rooms/" + r1.getPublicId() + "/connections/" + r2.getPublicId())
                        .with(authentication(pm1Auth)))
                .andExpect(status().isConflict());

        // 9. Virtual Suite availability interlock: true initially -> false when r1 is booked -> false when r2 is OOO -> true when cleared
        LocalDate checkIn = LocalDate.now().plusDays(15);
        LocalDate checkOut = LocalDate.now().plusDays(18);

        mockMvc.perform(get("/api/virtual-suites/" + vsPublicId)
                        .param("checkIn", checkIn.toString())
                        .param("checkOut", checkOut.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true));
        assertThat(roomInventoryPort.isVirtualSuiteAvailable(vsPublicId, checkIn, checkOut)).isTrue();

        Reservation booking = reservationRepository.saveAndFlush(new Reservation(
                checkIn, checkOut, 2, new BigDecimal("600.00"), "EUR", ReservationStatus.CONFIRMED, client, r1
        ));

        mockMvc.perform(get("/api/virtual-suites/" + vsPublicId)
                        .param("checkIn", checkIn.toString())
                        .param("checkOut", checkOut.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false));
        assertThat(roomInventoryPort.isVirtualSuiteAvailable(vsPublicId, checkIn, checkOut)).isFalse();

        reservationRepository.delete(booking);

        mockMvc.perform(put("/api/rooms/employee/" + r2.getPublicId() + "/operational-status")
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"newOperationalStatus\":\"OOO\",\"reason\":\"Plumbing maintenance\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/virtual-suites/" + vsPublicId)
                        .param("checkIn", checkIn.toString())
                        .param("checkOut", checkOut.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false));
        assertThat(roomInventoryPort.isVirtualSuiteAvailable(vsPublicId, checkIn, checkOut)).isFalse();

        // Clear OOO hold via maintenance -> VD (available returns true for future dates)
        mockMvc.perform(put("/api/rooms/employee/" + r2.getPublicId() + "/operational-status")
                        .with(authentication(adminAuth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"newOperationalStatus\":\"VD\",\"reason\":\"Repair completed\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/virtual-suites/" + vsPublicId)
                        .param("checkIn", checkIn.toString())
                        .param("checkOut", checkOut.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true));
        assertThat(roomInventoryPort.isVirtualSuiteAvailable(vsPublicId, checkIn, checkOut)).isTrue();

        // PUT with overlapping rooms succeeds cleanly; mismatched propertyPublicId fails 400
        String badPropBody = vsBody.replace(prop1.getPublicId().toString(), prop2.getPublicId().toString());
        mockMvc.perform(put("/api/virtual-suites/" + vsPublicId)
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badPropBody))
                .andExpect(status().isBadRequest());

        String inactiveVsBody = vsBody.replace("\"active\": true", "\"active\": false");
        mockMvc.perform(put("/api/virtual-suites/" + vsPublicId)
                        .with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(inactiveVsBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));

        // Inactive virtual suite BOLA: anonymous 404; other hotel PM cannot enumerate; owning PM / admin / auditor can
        User pm2 = saveUser("t3-pm2-" + UUID.randomUUID() + "@test.com", Role.PROPERTY_MANAGER);
        Authentication pm2Auth = authFor(pm2, Department.MANAGEMENT, true, Set.of(prop2.getId()));

        mockMvc.perform(get("/api/virtual-suites/" + vsPublicId))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/virtual-suites").param("includeInactive", "true")
                        .with(authentication(pm2Auth)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.code == '" + vsCode + "')]").isEmpty());
        mockMvc.perform(get("/api/virtual-suites")
                        .param("propertyPublicId", prop1.getPublicId().toString())
                        .param("includeInactive", "true")
                        .with(authentication(pm2Auth)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.code == '" + vsCode + "')]").isEmpty());
        mockMvc.perform(get("/api/virtual-suites")
                        .param("propertyPublicId", prop1.getPublicId().toString())
                        .param("includeInactive", "true")
                        .with(authentication(pm1Auth)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.code == '" + vsCode + "')]").isNotEmpty());
        mockMvc.perform(get("/api/virtual-suites/" + vsPublicId).with(authentication(auditorAuth)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));

        // 10. Clean up via API: delete Virtual Suite -> delete connection succeeds -> delete custom attribute succeeds
        mockMvc.perform(delete("/api/virtual-suites/" + vsPublicId).with(authentication(pm1Auth)))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/rooms/" + r1.getPublicId() + "/connections/" + r2.getPublicId()).with(authentication(pm1Auth)))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/room-attributes/" + attrPublicId).with(authentication(adminAuth)))
                .andExpect(status().isNoContent());
    }

    private User saveUser(String email, Role role) {
        return userRepository.saveAndFlush(new User(
                "Test", role.name(), email, null, "+33600000099", "1 Alpine Way",
                LocalDate.of(1990, 1, 1), role
        ));
    }

    private Room saveRoom(Long propertyId, String number) {
        Room r = new Room(number, RoomType.DELUXE, 2, new BigDecimal("250.00"), "EUR", RoomStatus.AVAILABLE);
        r.setPropertyId(propertyId);
        r.setOperationalStatus(OperationalRoomStatus.INS);
        return roomRepository.saveAndFlush(r);
    }

    private Authentication authFor(User user, Department dept, boolean activeEmployee, Set<Long> propertyIds) {
        UserPrincipal principal = new UserPrincipal(
                user.getId(), user.getPublicId(), user.getEmail(), user.getRole(),
                dept, activeEmployee, propertyIds, true
        );
        return new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
    }
}
