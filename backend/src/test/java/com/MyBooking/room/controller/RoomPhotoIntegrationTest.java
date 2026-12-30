package com.MyBooking.room.controller;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.common.security.UserPrincipal;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.hotel_management.HotelManagementApplication;
import com.MyBooking.room.domain.*;
import com.MyBooking.room.repository.PropertyRepository;
import com.MyBooking.room.repository.RoomPhotoRepository;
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
import java.util.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * P4-W4-T04 (V20): Integration tests for RoomPhotoController, Safe-URL XSS/SSRF rejections,
 * single-primary concurrency invariant, atomic reorder, RBAC/BOLA, and batched RoomResponseDto.photos.
 */
@SpringBootTest(classes = HotelManagementApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RoomPhotoIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private PropertyRepository propertyRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private RoomPhotoRepository roomPhotoRepository;
    @Autowired private UserRepository userRepository;

    @Test
    @DisplayName("Full gallery lifecycle, Safe-URL OWASP rejections, RBAC/BOLA, atomic reorder, and single-primary promotion")
    void endToEndRoomPhotoGalleryAndSecurity() throws Exception {
        Property prop1 = propertyRepository.saveAndFlush(new Property(
                "T4A-" + UUID.randomUUID().toString().substring(0, 4),
                "Alpine Main", "Overlook Collection", "Europe/Paris", "EUR", "1 Peak Rd", "FR"));
        Property prop2 = propertyRepository.saveAndFlush(new Property(
                "T4B-" + UUID.randomUUID().toString().substring(0, 4),
                "Alpine Annex", "Overlook Collection", "Europe/Paris", "EUR", "2 Peak Rd", "FR"));

        User admin = saveUser("t4-adm-" + UUID.randomUUID() + "@test.com", Role.SUPER_ADMIN);
        User pm1 = saveUser("t4-pm1-" + UUID.randomUUID() + "@test.com", Role.PROPERTY_MANAGER);
        User revMgr = saveUser("t4-rev-" + UUID.randomUUID() + "@test.com", Role.REVENUE_MANAGER);
        User auditor = saveUser("t4-aud-" + UUID.randomUUID() + "@test.com", Role.AUDITOR);
        User client = saveUser("t4-cli-" + UUID.randomUUID() + "@test.com", Role.CLIENT);

        Authentication adminAuth = authFor(admin, Department.MANAGEMENT, true, Set.of(prop1.getId(), prop2.getId()));
        Authentication pm1Auth = authFor(pm1, Department.MANAGEMENT, true, Set.of(prop1.getId()));
        Authentication revAuth = authFor(revMgr, Department.MANAGEMENT, true, Set.of(prop1.getId()));
        Authentication auditorAuth = authFor(auditor, Department.SECURITY, true, Set.of(prop1.getId(), prop2.getId()));
        Authentication clientAuth = authFor(client, null, false, Set.of());

        Room r1 = saveRoom(prop1.getId(), "G1-" + UUID.randomUUID().toString().substring(0, 4));
        Room r2 = saveRoom(prop2.getId(), "G2-" + UUID.randomUUID().toString().substring(0, 4));

        String base1 = "/api/rooms/" + r1.getPublicId() + "/photos";
        String base2 = "/api/rooms/" + r2.getPublicId() + "/photos";

        // 1. OWASP XSS / SSRF Safe-URL rejections (400 Bad Request)
        for (String badUrl : List.of(
                "javascript:alert(1)",
                "data:image/svg+xml;base64,PHN2Zy8+",
                "http://example.com/a.jpg",
                "/images/hotel/../secret.jpg",
                "https://169.254.169.254/latest/meta-data/a.jpg",
                "https://cdn.untrusted.example/a.jpg"
        )) {
            mockMvc.perform(post(base1).with(authentication(pm1Auth))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of("photoUrl", badUrl, "caption", "Bad"))))
                    .andExpect(status().isBadRequest());
        }

        // 1b. Control-char caption & invalid photoType return 400 (no 500 UTF-8 crash, no input reflection)
        mockMvc.perform(post(base1).with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "photoUrl", "/images/hotel/suite-deluxe.jpg",
                                "caption", "Suite\u0000101"
                        ))))
                .andExpect(status().isBadRequest());

        String reflectedSentinel = "BAD_TYPE_REFLECT_SENTINEL";
        MvcResult badTypeRes = mockMvc.perform(post(base1).with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "photoUrl", "/images/hotel/suite-deluxe.jpg",
                                "photoType", reflectedSentinel
                        ))))
                .andExpect(status().isBadRequest())
                .andReturn();
        assertThat(badTypeRes.getResponse().getContentAsString()).doesNotContain(reflectedSentinel);

        // 1c. Narrowed SecurityConfig: unauthenticated employee search returns 401
        mockMvc.perform(get("/api/rooms/employee/search"))
                .andExpect(status().isUnauthorized());

        // 2. RBAC & cross-property BOLA
        String validPayload = """
                {"photoUrl":"/images/hotel/suite-deluxe.jpg","caption":"Hero","photoType":"STANDARD","isPrimary":false,"isActive":true}
                """;
        mockMvc.perform(post(base1).contentType(MediaType.APPLICATION_JSON).content(validPayload))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post(base1).with(authentication(clientAuth)).contentType(MediaType.APPLICATION_JSON).content(validPayload))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(base1).with(authentication(revAuth)).contentType(MediaType.APPLICATION_JSON).content(validPayload))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(base1).with(authentication(auditorAuth)).contentType(MediaType.APPLICATION_JSON).content(validPayload))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(base2).with(authentication(pm1Auth)).contentType(MediaType.APPLICATION_JSON).content(validPayload))
                .andExpect(status().isForbidden());

        // 3. First active photo auto-promoted to primary
        MvcResult p1Res = mockMvc.perform(post(base1).with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON).content(validPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.isPrimary").value(true))
                .andExpect(jsonPath("$.displayOrder").value(1))
                .andExpect(jsonPath("$.photoType").value("STANDARD"))
                .andReturn();
        String p1Id = objectMapper.readTree(p1Res.getResponse().getContentAsString()).get("publicId").asString();

        // Add second active photo & third inactive photo (plus MODEL_3D_GLB hook)
        MvcResult p2Res = mockMvc.perform(post(base1).with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"photoUrl":"/images/hotel/hero-overlook.jpg","caption":"View","photoType":"VIEW","isPrimary":false,"isActive":true}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.isPrimary").value(false))
                .andExpect(jsonPath("$.displayOrder").value(2))
                .andReturn();
        String p2Id = objectMapper.readTree(p2Res.getResponse().getContentAsString()).get("publicId").asString();

        MvcResult p3Res = mockMvc.perform(post(base1).with(authentication(adminAuth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"photoUrl":"/images/hotel/models/suite-101.glb","caption":"3D Draft","photoType":"MODEL_3D_GLB","isPrimary":false,"isActive":false}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.photoType").value("MODEL_3D_GLB"))
                .andExpect(jsonPath("$.isActive").value(false))
                .andReturn();
        String p3Id = objectMapper.readTree(p3Res.getResponse().getContentAsString()).get("publicId").asString();

        // 4. includeInactive gating: anonymous/client/cross-property PM see only 2 active; PM1 & AUDITOR see all 3
        mockMvc.perform(get(base1).param("includeInactive", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
        mockMvc.perform(get(base1).param("includeInactive", "true").with(authentication(clientAuth)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
        mockMvc.perform(get(base1).param("includeInactive", "true").with(authentication(pm1Auth)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3));
        mockMvc.perform(get(base1).param("includeInactive", "true").with(authentication(auditorAuth)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3));

        // 5. Public GET /api/rooms/{roomPublicId} returns active photos without operationalStatus leakage
        MvcResult roomRes = mockMvc.perform(get("/api/rooms/" + r1.getPublicId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.photos.length()").value(2))
                .andExpect(jsonPath("$.photos[0].publicId").value(p1Id))
                .andExpect(jsonPath("$.photos[1].publicId").value(p2Id))
                .andExpect(jsonPath("$.operationalStatus").doesNotExist())
                .andExpect(jsonPath("$.allowedNextStatuses").doesNotExist())
                .andReturn();
        JsonNode roomJson = objectMapper.readTree(roomRes.getResponse().getContentAsString());
        assertThat(roomJson.has("id")).isFalse();

        // 6. Atomic reorder: rejects duplicate/missing/foreign; accepts full permutation
        mockMvc.perform(patch(base1 + "/reorder").with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("orderedPhotoPublicIds", List.of(p1Id, p1Id, p3Id)))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(patch(base1 + "/reorder").with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("orderedPhotoPublicIds", List.of(p1Id, p2Id)))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(patch(base1 + "/reorder").with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("orderedPhotoPublicIds", List.of(p1Id, p2Id, UUID.randomUUID().toString())))))
                .andExpect(status().isNotFound());

        mockMvc.perform(patch(base1 + "/reorder").with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("orderedPhotoPublicIds", List.of(p2Id, p3Id, p1Id)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].publicId").value(p2Id))
                .andExpect(jsonPath("$[0].displayOrder").value(1))
                .andExpect(jsonPath("$[1].publicId").value(p3Id))
                .andExpect(jsonPath("$[2].publicId").value(p1Id));

        // 7. Concurrent primary-photo promotion: strictly 1 primary remains
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch start = new CountDownLatch(1);
            Callable<Integer> promote1 = () -> {
                start.await();
                return mockMvc.perform(put(base1 + "/" + p1Id).with(authentication(pm1Auth))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"isPrimary\":true}"))
                        .andReturn().getResponse().getStatus();
            };
            Callable<Integer> promote2 = () -> {
                start.await();
                return mockMvc.perform(put(base1 + "/" + p2Id).with(authentication(adminAuth))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"isPrimary\":true}"))
                        .andReturn().getResponse().getStatus();
            };
            Future<Integer> f1 = pool.submit(promote1);
            Future<Integer> f2 = pool.submit(promote2);
            start.countDown();
            assertThat(f1.get(10, TimeUnit.SECONDS)).isEqualTo(200);
            assertThat(f2.get(10, TimeUnit.SECONDS)).isEqualTo(200);
        } finally {
            pool.shutdownNow();
        }
        long primaryCount = roomPhotoRepository.findAllByRoomIdAndIsPrimaryTrue(r1.getId()).size();
        assertThat(primaryCount).isEqualTo(1L);

        // 7b. Demoting the current primary via PUT promotes the other active photo (strictly 1 primary remains)
        UUID primaryBeforeDemote = roomPhotoRepository.findAllByRoomIdAndIsPrimaryTrue(r1.getId()).get(0).getPublicId();
        UUID otherActiveId = primaryBeforeDemote.toString().equals(p1Id) ? UUID.fromString(p2Id) : UUID.fromString(p1Id);
        mockMvc.perform(put(base1 + "/" + primaryBeforeDemote).with(authentication(pm1Auth))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"isPrimary\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isPrimary").value(false));
        List<RoomPhoto> primariesAfterDemote = roomPhotoRepository.findAllByRoomIdAndIsPrimaryTrue(r1.getId());
        assertThat(primariesAfterDemote).hasSize(1);
        assertThat(primariesAfterDemote.get(0).getPublicId()).isEqualTo(otherActiveId);

        // 8. Delete current primary -> next active photo auto-promoted
        UUID currentPrimaryId = roomPhotoRepository.findAllByRoomIdAndIsPrimaryTrue(r1.getId()).get(0).getPublicId();
        UUID expectedPromoted = currentPrimaryId.toString().equals(p1Id) ? UUID.fromString(p2Id) : UUID.fromString(p1Id);
        mockMvc.perform(delete(base1 + "/" + currentPrimaryId).with(authentication(pm1Auth)))
                .andExpect(status().isNoContent());

        mockMvc.perform(get(base1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].publicId").value(expectedPromoted.toString()))
                .andExpect(jsonPath("$[0].isPrimary").value(true));

        // Foreign room photo ID returns 404 (not leaked or deleted)
        mockMvc.perform(delete(base2 + "/" + p3Id).with(authentication(adminAuth)))
                .andExpect(status().isNotFound());
    }

    private User saveUser(String email, Role role) {
        return userRepository.saveAndFlush(new User(
                "Test", role.name(), email, null, "+33600000098", "1 Alpine Way",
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
