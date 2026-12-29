package com.MyBooking.room.controller;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.common.security.UserPrincipal;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.hotel_management.HotelManagementApplication;
import com.MyBooking.room.domain.OperationalRoomStatus;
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
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * P4-W4-T02: Integration tests for the 7-state operational room status machine,
 * role/BOLA guards, mandatory reasons, audit history timeline, Night Audit rollover,
 * and public DTO privacy.
 */
@SpringBootTest(classes = HotelManagementApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RoomOperationalStatusIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private RoomRepository roomRepository;
    @Autowired private PropertyRepository propertyRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private com.MyBooking.room.service.RoomService roomService;

    @Test
    @DisplayName("Full VD -> VC -> INS -> OC -> OD -> OC -> VD and OOO -> VD lifecycle with audit timeline")
    void fullOperationalLifecycleAndAuditHistory_ShouldWorkAcrossRoles() throws Exception {
        Property prop = propertyRepository.saveAndFlush(new Property(
            "OP-" + UUID.randomUUID().toString().substring(0, 5),
            "Overlook Ops", "Overlook Collection", "Europe/Paris", "EUR", "1 Summit Rd", "FR"
        ));
        Long propId = prop.getId();

        User hk = saveUser("hk-" + UUID.randomUUID() + "@test.com", Role.HOUSEKEEPING);
        User fd = saveUser("fd-" + UUID.randomUUID() + "@test.com", Role.FRONT_DESK);
        User maint = saveUser("maint-" + UUID.randomUUID() + "@test.com", Role.MAINTENANCE);
        User pm = saveUser("pm-" + UUID.randomUUID() + "@test.com", Role.PROPERTY_MANAGER);
        User auditor = saveUser("aud-" + UUID.randomUUID() + "@test.com", Role.AUDITOR);
        User admin = saveUser("adm-" + UUID.randomUUID() + "@test.com", Role.SUPER_ADMIN);

        Room room = saveRoom(propId, "OP-" + UUID.randomUUID().toString().substring(0, 4), OperationalRoomStatus.VD);
        String url = "/api/rooms/employee/" + room.getPublicId() + "/operational-status";

        // 1. Housekeeping cleans VD -> VC
        mockMvc.perform(put(url)
                .with(authentication(authFor(hk, Department.HOUSEKEEPING, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"VC\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("VC"))
            .andExpect(jsonPath("$.status").value("AVAILABLE"));

        // 2. Housekeeping cannot inspect VC -> INS (403)
        mockMvc.perform(put(url)
                .with(authentication(authFor(hk, Department.HOUSEKEEPING, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"INS\"}"))
            .andExpect(status().isForbidden());

        // 3. Front Desk inspects VC -> INS
        mockMvc.perform(put(url)
                .with(authentication(authFor(fd, Department.FRONT_DESK, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"INS\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("INS"))
            .andExpect(jsonPath("$.status").value("AVAILABLE"));

        // 4. Front Desk checks in INS -> OC
        mockMvc.perform(put(url)
                .with(authentication(authFor(fd, Department.FRONT_DESK, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"OC\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("OC"))
            .andExpect(jsonPath("$.status").value("OCCUPIED"));

        // 5. Manual REST Night Audit rollover records actual manager actor (automatic = false) and is idempotent
        mockMvc.perform(post("/api/rooms/employee/night-audit/stayover-rollover")
                .param("propertyPublicId", prop.getPublicId().toString())
                .with(authentication(authFor(pm, Department.MANAGEMENT, true, Set.of(propId)))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.transitionedCount").value(1));

        mockMvc.perform(post("/api/rooms/employee/night-audit/stayover-rollover")
                .param("propertyPublicId", prop.getPublicId().toString())
                .with(authentication(authFor(pm, Department.MANAGEMENT, true, Set.of(propId)))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.transitionedCount").value(0));

        // Verify manual rollover attributed to PM (not system) and automatic = false
        MvcResult afterManualRollover = mockMvc.perform(get("/api/rooms/employee/" + room.getPublicId() + "/status-history")
                .with(authentication(authFor(pm, Department.MANAGEMENT, true, Set.of(propId)))))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode manualEntry = objectMapper.readTree(afterManualRollover.getResponse().getContentAsString()).path("content").get(0);
        assertThat(manualEntry.path("automatic").asBoolean()).isFalse();
        assertThat(manualEntry.path("updatedByEmail").asString()).isEqualTo(pm.getEmail());

        // Over-length rollover reason (> 160 chars) returns 400 Bad Request (not 500)
        mockMvc.perform(post("/api/rooms/employee/night-audit/stayover-rollover")
                .param("propertyPublicId", prop.getPublicId().toString())
                .param("reason", "R".repeat(161))
                .with(authentication(authFor(pm, Department.MANAGEMENT, true, Set.of(propId)))))
            .andExpect(status().isBadRequest());

        // 6. Housekeeping services stayover OD -> OC
        mockMvc.perform(put(url)
                .with(authentication(authFor(hk, Department.HOUSEKEEPING, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"OC\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("OC"));

        // 7. Front Desk checks out OC -> VD
        mockMvc.perform(put(url)
                .with(authentication(authFor(fd, Department.FRONT_DESK, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"VD\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("VD"))
            .andExpect(jsonPath("$.status").value("AVAILABLE"));

        // 8. Missing mandatory reason on VD -> OOO returns 400
        mockMvc.perform(put(url)
                .with(authentication(authFor(hk, Department.HOUSEKEEPING, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"OOO\",\"reason\":\"   \"}"))
            .andExpect(status().isBadRequest());

        // 9. Illegal non-standard transition VD -> OC by FRONT_DESK returns 409
        mockMvc.perform(put(url)
                .with(authentication(authFor(fd, Department.FRONT_DESK, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"OC\",\"reason\":\"Trying to skip\"}"))
            .andExpect(status().isConflict());

        // 10. Valid VD -> OOO with reason, then Maintenance clears OOO -> VD
        mockMvc.perform(put(url)
                .with(authentication(authFor(hk, Department.HOUSEKEEPING, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"OOO\",\"reason\":\"HVAC valve leak\",\"notes\":\"Floor 1 shutoff\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("OOO"))
            .andExpect(jsonPath("$.status").value("OUT_OF_SERVICE"));

        mockMvc.perform(put(url)
                .with(authentication(authFor(maint, Department.MAINTENANCE, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"VD\",\"reason\":\"Valve replaced\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("VD"))
            .andExpect(jsonPath("$.status").value("AVAILABLE"));

        // 11. SUPER_ADMIN emergency override requires reason (400 without, 200 with)
        mockMvc.perform(put(url)
                .with(authentication(authFor(admin, Department.ALL, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"INS\"}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(put(url)
                .with(authentication(authFor(admin, Department.ALL, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"INS\",\"reason\":\"VIP manual inspection override\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("INS"));

        // 12. AUDITOR can read history timeline (zero BIGINT IDs) but cannot mutate (403)
        mockMvc.perform(put(url)
                .with(authentication(authFor(auditor, Department.ALL, false, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"VD\",\"reason\":\"Audit blocked\"}"))
            .andExpect(status().isForbidden());

        MvcResult histRes = mockMvc.perform(get("/api/rooms/employee/" + room.getPublicId() + "/status-history")
                .with(authentication(authFor(auditor, Department.ALL, false, Set.of(propId)))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content.length()").value(9))
            .andReturn();
        JsonNode firstItem = objectMapper.readTree(histRes.getResponse().getContentAsString()).path("content").get(0);
        assertThat(firstItem.has("id")).isFalse();
        assertThat(firstItem.has("roomId")).isFalse();
        assertThat(firstItem.has("propertyId")).isFalse();
        assertThat(firstItem.path("newOperationalStatus").asString()).isEqualTo("INS");
    }

    @Test
    @DisplayName("Cross-property BOLA returns 403 and public GET /api/rooms omits internal operationalStatus")
    void crossPropertyIsolationAndPublicPrivacy_ShouldHold() throws Exception {
        Property p1 = propertyRepository.saveAndFlush(new Property(
            "CP1-" + UUID.randomUUID().toString().substring(0, 4),
            "Prop One", "Overlook Collection", "Europe/Paris", "EUR", "1 Main St", "FR"
        ));
        Property p2 = propertyRepository.saveAndFlush(new Property(
            "CP2-" + UUID.randomUUID().toString().substring(0, 4),
            "Prop Two", "Overlook Collection", "Europe/Paris", "EUR", "2 Main St", "FR"
        ));
        Room roomP2 = saveRoom(p2.getId(), "BOLA-" + UUID.randomUUID().toString().substring(0, 4), OperationalRoomStatus.VD);
        User hkP1 = saveUser("hkp1-" + UUID.randomUUID() + "@test.com", Role.HOUSEKEEPING);

        // Cross-property transition -> 403
        mockMvc.perform(put("/api/rooms/employee/" + roomP2.getPublicId() + "/operational-status")
                .with(authentication(authFor(hkP1, Department.HOUSEKEEPING, true, Set.of(p1.getId()))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"VC\"}"))
            .andExpect(status().isForbidden());

        // Cross-property history read -> 403
        mockMvc.perform(get("/api/rooms/employee/" + roomP2.getPublicId() + "/status-history")
                .with(authentication(authFor(hkP1, Department.HOUSEKEEPING, true, Set.of(p1.getId())))))
            .andExpect(status().isForbidden());

        // Public GET /api/rooms/{publicId} must NOT leak operationalStatus or allowedNextStatuses
        MvcResult pubRes = mockMvc.perform(get("/api/rooms/" + roomP2.getPublicId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("AVAILABLE"))
            .andReturn();
        JsonNode pubJson = objectMapper.readTree(pubRes.getResponse().getContentAsString());
        assertThat(pubJson.has("operationalStatus")).isFalse();
        assertThat(pubJson.has("allowedNextStatuses")).isFalse();
    }

    @Test
    @DisplayName("Adversarial regressions: legacy /status guard, REVENUE_MANAGER catalog guard, narrowed history RBAC, OC->OOS, OOO->OOS, auto rollover actor")
    void adversarialRegressions_ShouldBlockEveryBypass() throws Exception {
        Property prop = propertyRepository.saveAndFlush(new Property(
            "ADV-" + UUID.randomUUID().toString().substring(0, 4),
            "Overlook Adv", "Overlook Collection", "Europe/Paris", "EUR", "9 Alpine Way", "FR"
        ));
        Long propId = prop.getId();

        User hk = saveUser("adv-hk-" + UUID.randomUUID() + "@test.com", Role.HOUSEKEEPING);
        User maint = saveUser("adv-maint-" + UUID.randomUUID() + "@test.com", Role.MAINTENANCE);
        User fd = saveUser("adv-fd-" + UUID.randomUUID() + "@test.com", Role.FRONT_DESK);
        User pm = saveUser("adv-pm-" + UUID.randomUUID() + "@test.com", Role.PROPERTY_MANAGER);
        User rev = saveUser("adv-rev-" + UUID.randomUUID() + "@test.com", Role.REVENUE_MANAGER);
        User ev = saveUser("adv-ev-" + UUID.randomUUID() + "@test.com", Role.EVENT_COORDINATOR);
        User aud = saveUser("adv-aud-" + UUID.randomUUID() + "@test.com", Role.AUDITOR);
        User adm = saveUser("adv-adm-" + UUID.randomUUID() + "@test.com", Role.SUPER_ADMIN);

        Room oooRoom = saveRoom(propId, "A-" + UUID.randomUUID().toString().substring(0, 4), OperationalRoomStatus.OOO);
        Room vdRoom = saveRoom(propId, "V-" + UUID.randomUUID().toString().substring(0, 4), OperationalRoomStatus.VD);
        Room ocRoom = saveRoom(propId, "O-" + UUID.randomUUID().toString().substring(0, 4), OperationalRoomStatus.OC);

        // 1. Legacy PUT /employee/{id}/status CANNOT let HOUSEKEEPING clear OOO -> AVAILABLE (403)
        mockMvc.perform(put("/api/rooms/employee/" + oooRoom.getPublicId() + "/status")
                .with(authentication(authFor(hk, Department.HOUSEKEEPING, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newStatus\":\"AVAILABLE\"}"))
            .andExpect(status().isForbidden());

        // 2. Legacy PUT /employee/{id}/status CANNOT let FRONT_DESK jump VD -> OCCUPIED (409)
        mockMvc.perform(put("/api/rooms/employee/" + vdRoom.getPublicId() + "/status")
                .with(authentication(authFor(fd, Department.FRONT_DESK, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newStatus\":\"OCCUPIED\"}"))
            .andExpect(status().isConflict());

        // 3. FRONT_DESK cannot flag occupied OC -> OOS (403)
        mockMvc.perform(put("/api/rooms/employee/" + ocRoom.getPublicId() + "/operational-status")
                .with(authentication(authFor(fd, Department.FRONT_DESK, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"OOS\",\"reason\":\"Attempt on occupied\"}"))
            .andExpect(status().isForbidden());

        // 4. MAINTENANCE can reclassify already-blocked OOO -> OOS with reason (200)
        mockMvc.perform(put("/api/rooms/employee/" + oooRoom.getPublicId() + "/operational-status")
                .with(authentication(authFor(maint, Department.MAINTENANCE, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newOperationalStatus\":\"OOS\",\"reason\":\"Downgraded to minor repair\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operationalStatus").value("OOS"));

        // 5. REVENUE_MANAGER PUT /api/rooms/{id}: unchanged status allowed (200), status change denied (403)
        String sameStatusPayload = """
            {"number":"%s","roomType":"DELUXE","capacity":2,"price":299.00,"currency":"EUR","status":"AVAILABLE"}
            """.formatted(vdRoom.getNumber());
        mockMvc.perform(put("/api/rooms/" + vdRoom.getPublicId())
                .with(authentication(authFor(rev, Department.MANAGEMENT, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content(sameStatusPayload))
            .andExpect(status().isOk());

        String changedStatusPayload = """
            {"number":"%s","roomType":"DELUXE","capacity":2,"price":299.00,"currency":"EUR","status":"OUT_OF_SERVICE"}
            """.formatted(vdRoom.getNumber());
        mockMvc.perform(put("/api/rooms/" + vdRoom.getPublicId())
                .with(authentication(authFor(rev, Department.MANAGEMENT, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content(changedStatusPayload))
            .andExpect(status().isForbidden());

        // 6. SUPER_ADMIN changing status via PUT /api/rooms/{id} appends an audit history row
        mockMvc.perform(put("/api/rooms/" + vdRoom.getPublicId())
                .with(authentication(authFor(adm, Department.ALL, true, Set.of(propId))))
                .contentType(MediaType.APPLICATION_JSON)
                .content(changedStatusPayload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("OUT_OF_SERVICE"));

        mockMvc.perform(get("/api/rooms/employee/" + vdRoom.getPublicId() + "/status-history")
                .with(authentication(authFor(adm, Department.ALL, true, Set.of(propId)))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].newStatus").value("OUT_OF_SERVICE"))
            .andExpect(jsonPath("$.content[0].updatedByEmail").value(adm.getEmail()));

        // 7. Narrowed status-history RBAC: AUDITOR, FRONT_DESK, PROPERTY_MANAGER, SUPER_ADMIN -> 200;
        //    HOUSEKEEPING, MAINTENANCE, EVENT_COORDINATOR, REVENUE_MANAGER -> 403
        String histUrl = "/api/rooms/employee/" + oooRoom.getPublicId() + "/status-history";
        mockMvc.perform(get(histUrl).with(authentication(authFor(aud, Department.ALL, false, Set.of(propId)))))
            .andExpect(status().isOk());
        mockMvc.perform(get(histUrl).with(authentication(authFor(fd, Department.FRONT_DESK, true, Set.of(propId)))))
            .andExpect(status().isOk());
        mockMvc.perform(get(histUrl).with(authentication(authFor(pm, Department.MANAGEMENT, true, Set.of(propId)))))
            .andExpect(status().isOk());
        mockMvc.perform(get(histUrl).with(authentication(authFor(adm, Department.ALL, true, Set.of(propId)))))
            .andExpect(status().isOk());

        mockMvc.perform(get(histUrl).with(authentication(authFor(hk, Department.HOUSEKEEPING, true, Set.of(propId)))))
            .andExpect(status().isForbidden());
        mockMvc.perform(get(histUrl).with(authentication(authFor(maint, Department.MAINTENANCE, true, Set.of(propId)))))
            .andExpect(status().isForbidden());
        mockMvc.perform(get(histUrl).with(authentication(authFor(ev, Department.MANAGEMENT, true, Set.of(propId)))))
            .andExpect(status().isForbidden());
        mockMvc.perform(get(histUrl).with(authentication(authFor(rev, Department.MANAGEMENT, true, Set.of(propId)))))
            .andExpect(status().isForbidden());

        // 8. Scheduled Night Audit rollover records system@hotel.com and automatic = true
        int autoCount = roomService.runStayoverDirtyRolloverForProperty(propId, "Night Audit scheduled rollover");
        assertThat(autoCount).isEqualTo(1);
        MvcResult autoHist = mockMvc.perform(get("/api/rooms/employee/" + ocRoom.getPublicId() + "/status-history")
                .with(authentication(authFor(pm, Department.MANAGEMENT, true, Set.of(propId)))))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode autoEntry = objectMapper.readTree(autoHist.getResponse().getContentAsString()).path("content").get(0);
        assertThat(autoEntry.path("automatic").asBoolean()).isTrue();
        assertThat(autoEntry.path("updatedByEmail").asString()).isEqualTo("system@hotel.com");
    }

    private User saveUser(String email, Role role) {
        return userRepository.saveAndFlush(new User(
            "Test", role.name(), email, null, "+33600000099", "Paris", LocalDate.of(1990, 1, 1), role
        ));
    }

    private Room saveRoom(Long propertyId, String number, OperationalRoomStatus opStatus) {
        Room room = new Room();
        room.setPropertyId(propertyId);
        room.setNumber(number);
        room.setRoomType(RoomType.DELUXE);
        room.setCapacity(2);
        room.setPrice(new BigDecimal("250.00"));
        room.setCurrency("EUR");
        room.applyOperationalStatus(opStatus);
        return roomRepository.saveAndFlush(room);
    }

    private Authentication authFor(User user, Department dept, boolean activeEmp, Set<Long> propertyIds) {
        UserPrincipal principal = new UserPrincipal(
            user.getId(), user.getPublicId(), user.getEmail(), user.getRole(),
            dept, activeEmp, propertyIds, true
        );
        return new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
    }
}
