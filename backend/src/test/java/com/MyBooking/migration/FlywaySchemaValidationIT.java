package com.MyBooking.migration;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.employee.domain.Department;
import com.MyBooking.employee.domain.Employee;
import com.MyBooking.employee.domain.EmployeeStatus;
import com.MyBooking.employee.domain.LeaveRequest;
import com.MyBooking.employee.domain.LeaveRequestStatus;
import com.MyBooking.employee.domain.Shift;
import com.MyBooking.employee.domain.Training;
import com.MyBooking.employee.repository.EmployeeRepository;
import com.MyBooking.employee.repository.LeaveRequestRepository;
import com.MyBooking.employee.repository.ShiftRepository;
import com.MyBooking.employee.repository.TrainingRepository;
import com.MyBooking.hotel_management.HotelManagementApplication;
import com.MyBooking.installation.domain.Installation;
import com.MyBooking.installation.repository.InstallationRepository;
import com.MyBooking.reservation.domain.Reservation;
import com.MyBooking.reservation.domain.ReservationStatus;
import com.MyBooking.reservation.repository.ReservationRepository;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.RoomType;
import com.MyBooking.room.repository.RoomRepository;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationState;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * CICD-006 + IDP-T03 + IDP-T04 + IDP-T05:
 * Fail-closed PostgreSQL 16.6-alpine Flyway V1..V12 migration, Hibernate ddl-auto=validate
 * across all 23 JPA entities (19 Tier A + 4 Tier B), external IdP pair constraints (V10),
 * and RFC 9562 UUIDv7 backfill + Dual-Key repository verification.
 */
@SpringBootTest(classes = HotelManagementApplication.class)
@ActiveProfiles("test")
@Testcontainers
class FlywaySchemaValidationIT {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16.6-alpine")
            .withDatabaseName("mybooking_flyway_test")
            .withUsername("test")
            .withPassword("test");

    @DynamicPropertySource
    static void configurePostgresAndFlywayValidate(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.flyway.enabled", () -> "true");
        registry.add("spring.flyway.locations", () -> "classpath:db/migration");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    }

    private static final List<String> DOMAIN_SCHEMAS = List.of(
            "auth", "work", "room", "booking", "event", "loyalty", "feedback"
    );

    private static final Map<String, String> TIER_A_TABLE_SCHEMAS = new LinkedHashMap<>() {{
        put("app_user", "auth");
        put("employee", "work");
        put("property", "room");
        put("room", "room");
        put("room_photo", "room");
        put("room_attribute", "room");
        put("virtual_suite", "room");
        put("equipment", "room");
        put("installation", "room");
        put("reservation", "booking");
        put("feedback", "feedback");
        put("feedback_reply", "feedback");
        put("event", "event");
        put("event_booking", "event");
        put("loyalty_account", "loyalty");
        put("loyalty_transaction", "loyalty");
        put("announcement", "work");
        put("announcement_reply", "work");
        put("employee_task", "work");
        put("leave_request", "work");
        put("shift", "work");
        put("training", "work");
    }};

    private static final Map<String, String> TIER_B_TABLE_SCHEMAS = new LinkedHashMap<>() {{
        put("notification_preference", "auth");
        put("room_status_update", "room");
        put("room_attribute_assignment", "room");
        put("room_connection", "room");
        put("virtual_suite_component", "room");
        put("employee_training", "work");
        put("employee_property_assignment", "work");
        put("event_notification", "event");
    }};

    @Autowired
    private Flyway flyway;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EmployeeRepository employeeRepository;

    @Autowired
    private RoomRepository roomRepository;

    @Autowired
    private InstallationRepository installationRepository;

    @Autowired
    private ReservationRepository reservationRepository;

    @Autowired
    private LeaveRequestRepository leaveRequestRepository;

    @Autowired
    private ShiftRepository shiftRepository;

    @Autowired
    private TrainingRepository trainingRepository;

    @Test
    @DisplayName("IDP-T03..T05 / P4-W1..W2-T02: Flyway V1..V16 apply cleanly across 7 isolated schemas with 0 cross-schema FKs and Hibernate ddl-auto=validate passes")
    void flywayV1ThroughV16_AndHibernateDdlAutoValidate_ShouldPassOnPostgres16() {
        MigrationInfo[] applied = flyway.info().applied();
        assertThat(applied).hasSizeGreaterThanOrEqualTo(20);
        assertThat(Arrays.stream(applied).map(MigrationInfo::getState))
                .allMatch(state -> state == MigrationState.SUCCESS);

        // P4-W4-T03 (V19): 10 curated ABS attributes seeded with valid RFC 9562 UUIDv7s
        Integer seededAttrCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM room.room_attribute WHERE active = TRUE", Integer.class);
        assertThat(seededAttrCount).isEqualTo(10);
        List<UUID> seededAttrIds = jdbcTemplate.queryForList(
                "SELECT public_id FROM room.room_attribute", UUID.class);
        assertThat(seededAttrIds).allSatisfy(id -> {
            assertThat(id.version()).isEqualTo(7);
            assertThat(id.variant()).isEqualTo(2);
        });

        // P4-W4-T03 (V19): chk_room_connection_order rejects room_a_id >= room_b_id
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO room.room_connection (property_id, room_a_id, room_b_id, connection_type) VALUES (1, 1, 1, 'INTERIOR_DOOR')"
        )).isInstanceOf(DataIntegrityViolationException.class);

        // P4-W4-T03 (V19): uq_virtual_suite_property_code rejects duplicate suite code in same property
        jdbcTemplate.update(
                "INSERT INTO room.virtual_suite (public_id, property_id, code, name, price, currency, capacity, active) " +
                "VALUES ('01900000-0019-7000-8000-0000000000f1'::uuid, 1, 'VS_FLYWAY_DUP', 'Flyway Test Suite', 500.00, 'EUR', 4, TRUE)"
        );
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO room.virtual_suite (public_id, property_id, code, name, price, currency, capacity, active) " +
                "VALUES ('01900000-0019-7000-8000-0000000000f2'::uuid, 1, 'VS_FLYWAY_DUP', 'Dup Suite', 550.00, 'EUR', 4, TRUE)"
        )).isInstanceOf(DataIntegrityViolationException.class);
        jdbcTemplate.update("DELETE FROM room.virtual_suite WHERE code = 'VS_FLYWAY_DUP'");

        // P4-W2-T02: auth.app_user.role accepts all 10 granular roles (VARCHAR(32)) and rejects invalid roles
        User eventCoord = userRepository.saveAndFlush(new User(
                "Event", "Coord", "event.coord.v16@mybooking.local", null,
                "+33612340001", "Paris", LocalDate.of(1992, 1, 1), Role.EVENT_COORDINATOR));
        assertThat(eventCoord.getRole()).isEqualTo(Role.EVENT_COORDINATOR);

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO auth.app_user (public_id, first_name, last_name, email, phone, address, birth_date, role) " +
                "VALUES (gen_random_uuid(), 'Bad', 'Role', 'bad.role@mybooking.local', '+33612340002', 'Addr', '1990-01-01', 'UNKNOWN_ROLE')"
        )).isInstanceOf(DataIntegrityViolationException.class);

        // P4-W4-T01: Flyway V17 replaces global uq_room_number with composite uq_room_property_number
        assertThat(applied).hasSizeGreaterThanOrEqualTo(17);

        Integer globalRoomNumberUq = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pg_constraint con " +
                "JOIN pg_class c ON c.oid = con.conrelid " +
                "JOIN pg_namespace n ON n.oid = c.relnamespace " +
                "JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'number' " +
                "WHERE n.nspname = 'room' AND c.relname = 'room' " +
                "AND con.contype = 'u' AND con.conkey = ARRAY[a.attnum]",
                Integer.class);
        assertThat(globalRoomNumberUq).as("Global single-column UNIQUE on room.room(number) must be dropped by V17").isZero();

        Integer compositeRoomUq = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pg_constraint con " +
                "JOIN pg_class c ON c.oid = con.conrelid " +
                "JOIN pg_namespace n ON n.oid = c.relnamespace " +
                "WHERE n.nspname = 'room' AND c.relname = 'room' " +
                "AND con.conname = 'uq_room_property_number' AND con.contype = 'u'",
                Integer.class);
        assertThat(compositeRoomUq).isEqualTo(1);

        // Distinct properties may share room number "V17-101"
        jdbcTemplate.update(
                "INSERT INTO room.room (public_id, property_id, number, room_type, capacity, price, currency, status, building, floor, area_sqm) " +
                "VALUES (gen_random_uuid(), 1, 'V17-101', 'DELUXE', 2, 220.00, 'EUR', 'AVAILABLE', 'Main Lodge', 1, 42.50)");
        jdbcTemplate.update(
                "INSERT INTO room.room (public_id, property_id, number, room_type, capacity, price, currency, status, building, floor, area_sqm) " +
                "VALUES (gen_random_uuid(), 2, 'V17-101', 'FAMILY', 4, 480.00, 'EUR', 'AVAILABLE', 'Alpine Annex', 1, 68.00)");

        // Duplicate (property_id, number) MUST fail uq_room_property_number
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO room.room (public_id, property_id, number, room_type, capacity, price, currency, status) " +
                "VALUES (gen_random_uuid(), 1, 'V17-101', 'SINGLE', 1, 150.00, 'EUR', 'AVAILABLE')"
        )).isInstanceOf(DataIntegrityViolationException.class);

        // Negative or zero area_sqm MUST fail chk_room_area_sqm_positive
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO room.room (public_id, property_id, number, room_type, capacity, price, currency, status, area_sqm) " +
                "VALUES (gen_random_uuid(), 1, 'V17-BAD', 'SINGLE', 1, 150.00, 'EUR', 'AVAILABLE', 0.00)"
        )).isInstanceOf(DataIntegrityViolationException.class);

        // P4-W4-T02: Flyway V18 adds 7-state operational_status & expands room_status_update audit trail
        assertThat(applied).hasSizeGreaterThanOrEqualTo(18);

        String v18DefaultOpStatus = jdbcTemplate.queryForObject(
                "SELECT operational_status FROM room.room WHERE property_id = 1 AND number = 'V17-101'",
                String.class);
        assertThat(v18DefaultOpStatus).isEqualTo("INS");

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO room.room (public_id, property_id, number, room_type, capacity, price, currency, status, operational_status) " +
                "VALUES (gen_random_uuid(), 1, 'V18-BAD', 'SINGLE', 1, 150.00, 'EUR', 'AVAILABLE', 'BOGUS')"
        )).isInstanceOf(DataIntegrityViolationException.class);

        Integer reasonMaxLen = jdbcTemplate.queryForObject(
                "SELECT character_maximum_length FROM information_schema.columns " +
                "WHERE table_schema = 'room' AND table_name = 'room_status_update' AND column_name = 'update_reason'",
                Integer.class);
        assertThat(reasonMaxLen).isEqualTo(160);

        Integer rsuNewCols = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM information_schema.columns " +
                "WHERE table_schema = 'room' AND table_name = 'room_status_update' " +
                "AND column_name IN ('property_id', 'previous_operational_status', 'new_operational_status')",
                Integer.class);
        assertThat(rsuNewCols).isEqualTo(3);

        // P4-W4-T04: Flyway V20 enforces single active primary photo per room via partial unique index
        Integer singlePrimaryIdxCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pg_indexes WHERE schemaname = 'room' AND tablename = 'room_photo' " +
                "AND indexname = 'uq_room_photo_single_primary'",
                Integer.class);
        assertThat(singlePrimaryIdxCount).isEqualTo(1);

        Long v20RoomId = jdbcTemplate.queryForObject(
                "SELECT id FROM room.room WHERE property_id = 1 AND number = 'V17-101'",
                Long.class);
        jdbcTemplate.update(
                "INSERT INTO room.room_photo (public_id, room_id, photo_url, display_order, is_primary, is_active, photo_type) " +
                "VALUES (gen_random_uuid(), ?, '/images/hotel/suite-deluxe.jpg', 1, TRUE, TRUE, 'STANDARD')",
                v20RoomId);
        // Second active primary on same room MUST fail uq_room_photo_single_primary
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO room.room_photo (public_id, room_id, photo_url, display_order, is_primary, is_active, photo_type) " +
                "VALUES (gen_random_uuid(), ?, '/images/hotel/hero-overlook.jpg', 2, TRUE, TRUE, 'VIEW')",
                v20RoomId))
                .isInstanceOf(DataIntegrityViolationException.class);
        // Non-primary active photo and inactive photo MUST succeed
        jdbcTemplate.update(
                "INSERT INTO room.room_photo (public_id, room_id, photo_url, display_order, is_primary, is_active, photo_type) " +
                "VALUES (gen_random_uuid(), ?, '/images/hotel/hero-overlook.jpg', 2, FALSE, TRUE, 'VIEW')",
                v20RoomId);
        jdbcTemplate.update(
                "INSERT INTO room.room_photo (public_id, room_id, photo_url, display_order, is_primary, is_active, photo_type) " +
                "VALUES (gen_random_uuid(), ?, '/images/hotel/event-spa.jpg', 3, FALSE, FALSE, 'AMENITY')",
                v20RoomId);

        // P4-W2-T01: Default flagship property OVLK-01 (id = 1) must be seeded in room.property
        Integer defaultPropCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM room.property WHERE id = 1 AND code = 'OVLK-01' AND active = TRUE",
                Integer.class);
        assertThat(defaultPropCount).isEqualTo(1);

        // P4-W1-T02: Zero cross-schema foreign keys may exist across the 7 domain schemas
        List<String> crossSchemaFks = jdbcTemplate.queryForList(
                "SELECT src_ns.nspname || '.' || src_tbl.relname || '.' || con.conname || ' -> ' || dst_ns.nspname || '.' || dst_tbl.relname " +
                "FROM pg_constraint con " +
                "JOIN pg_class src_tbl ON src_tbl.oid = con.conrelid " +
                "JOIN pg_namespace src_ns ON src_ns.oid = src_tbl.relnamespace " +
                "JOIN pg_class dst_tbl ON dst_tbl.oid = con.confrelid " +
                "JOIN pg_namespace dst_ns ON dst_ns.oid = dst_tbl.relnamespace " +
                "WHERE con.contype = 'f' " +
                "  AND src_ns.nspname IN ('auth','work','room','booking','event','loyalty','feedback') " +
                "  AND dst_ns.nspname IN ('auth','work','room','booking','event','loyalty','feedback') " +
                "  AND src_ns.nspname <> dst_ns.nspname",
                String.class);
        assertThat(crossSchemaFks).as("Zero cross-schema foreign keys allowed after V14").isEmpty();

        // P4-W1-T02: Intra-schema foreign keys must remain strictly intact
        List<String> intraSchemaFkPairs = jdbcTemplate.queryForList(
                "SELECT DISTINCT src_ns.nspname || '.' || src_tbl.relname || '->' || dst_ns.nspname || '.' || dst_tbl.relname " +
                "FROM pg_constraint con " +
                "JOIN pg_class src_tbl ON src_tbl.oid = con.conrelid " +
                "JOIN pg_namespace src_ns ON src_ns.oid = src_tbl.relnamespace " +
                "JOIN pg_class dst_tbl ON dst_tbl.oid = con.confrelid " +
                "JOIN pg_namespace dst_ns ON dst_ns.oid = dst_tbl.relnamespace " +
                "WHERE con.contype = 'f' AND src_ns.nspname = dst_ns.nspname",
                String.class);
        assertThat(intraSchemaFkPairs).contains(
                "auth.notification_preference->auth.app_user",
                "work.announcement_reply->work.announcement",
                "work.employee_training->work.training",
                "room.room_photo->room.room",
                "room.room_status_update->room.room",
                "event.event_booking->event.event",
                "event.event_notification->event.event_booking",
                "loyalty.loyalty_transaction->loyalty.loyalty_account",
                "feedback.feedback_reply->feedback.feedback"
        );

        // P4-W1-T01: All 7 domain schemas must exist
        List<String> existingSchemas = jdbcTemplate.queryForList(
                "SELECT schema_name FROM information_schema.schemata WHERE schema_name IN ('auth','work','room','booking','event','loyalty','feedback')",
                String.class);
        assertThat(existingSchemas).containsExactlyInAnyOrderElementsOf(DOMAIN_SCHEMAS);

        // P4-W1-T01: Zero application tables may remain in public (only flyway_schema_history)
        List<String> publicTables = jdbcTemplate.queryForList(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
                String.class);
        assertThat(publicTables).containsExactly("flyway_schema_history");

        // P4-W1-T01: Join table room_equipment must live in room schema
        Integer roomEquipmentCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'room' AND tablename = 'room_equipment'",
                Integer.class);
        assertThat(roomEquipmentCount).isEqualTo(1);

        // Verify all 19 Tier A tables reside in their owning schema with non-null public_id UUID and uq_<tbl>_public_id unique index
        for (Map.Entry<String, String> entry : TIER_A_TABLE_SCHEMAS.entrySet()) {
            String table = entry.getKey();
            String schema = entry.getValue();

            Integer colCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.columns " +
                    "WHERE table_schema = ? AND table_name = ? AND column_name = 'public_id' " +
                    "AND data_type = 'uuid' AND is_nullable = 'NO'",
                    Integer.class, schema, table);
            assertThat(colCount).as("Tier A table %s.%s must have NOT NULL UUID public_id", schema, table).isEqualTo(1);

            Integer nullCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM " + schema + "." + table + " WHERE public_id IS NULL",
                    Integer.class);
            assertThat(nullCount).as("Tier A table %s.%s must have 0 NULL public_id rows", schema, table).isZero();

            Integer idxCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM pg_indexes WHERE schemaname = ? AND tablename = ? AND indexname = ?",
                    Integer.class, schema, table, "uq_" + table + "_public_id");
            assertThat(idxCount).as("Tier A table %s.%s must have unique index uq_%s_public_id", schema, table, table).isEqualTo(1);
        }

        // Verify all 4 Tier B tables reside in their owning schema and do NOT have a surrogate public_id column
        for (Map.Entry<String, String> entry : TIER_B_TABLE_SCHEMAS.entrySet()) {
            String table = entry.getKey();
            String schema = entry.getValue();

            Integer tblCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM pg_tables WHERE schemaname = ? AND tablename = ?",
                    Integer.class, schema, table);
            assertThat(tblCount).as("Tier B table %s.%s must exist in owning schema", schema, table).isEqualTo(1);

            Integer colCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.columns " +
                    "WHERE table_schema = ? AND table_name = ? AND column_name = 'public_id'",
                    Integer.class, schema, table);
            assertThat(colCount).as("Tier B table %s.%s must NOT have surrogate public_id", schema, table).isZero();
        }

        // Verify V6/V7/V8 seed rows were backfilled by V12 pg_temp.gen_uuid_v7 with valid RFC 9562 version 7, variant 2 UUIDs
        User seededAdmin = userRepository.findByEmail("admin@example.com").orElseThrow();
        assertThat(seededAdmin.getPublicId()).isNotNull();
        assertThat(seededAdmin.getPublicId().version()).isEqualTo(7);
        assertThat(seededAdmin.getPublicId().variant()).isEqualTo(2);

        User seededEmployeeUser = userRepository.findByEmail("employee@example.com").orElseThrow();
        Employee seededEmployee = employeeRepository.findByUserId(seededEmployeeUser.getId()).orElseThrow();
        assertThat(seededEmployee.getPublicId()).isNotNull();
        assertThat(seededEmployee.getPublicId().version()).isEqualTo(7);
        assertThat(seededEmployee.getPublicId().variant()).isEqualTo(2);
        // Employee publicId must be distinct from User publicId (Phase 4 work schema decoupling)
        assertThat(seededEmployee.getPublicId()).isNotEqualTo(seededEmployeeUser.getPublicId());

        List<Installation> installations = installationRepository.findAll();
        assertThat(installations).hasSizeGreaterThanOrEqualTo(6);
        for (Installation inst : installations) {
            assertThat(inst.getPublicId()).isNotNull();
            assertThat(inst.getPublicId().version()).isEqualTo(7);
            assertThat(inst.getPublicId().variant()).isEqualTo(2);
        }
    }

    @Test
    @DisplayName("IDP-T03 (V10): app_user enforces nullable password, chk_app_user_external_identity_pair, and uq_app_user_external_identity")
    void v10ExternalIdentityConstraints_ShouldEnforcePairSymmetryAndUniqueness() {
        String issuer = "http://127.0.0.1:8180/realms/mybooking";
        String subject = "00000000-0000-4000-a000-000000000099";

        // 1. Valid JIT-style user with null password and paired (external_issuer, external_subject)
        User jitClient = new User(
                "Jit", "Client", "jit.client@mybooking.local", null,
                "+33612345678", "10 Rue de Rivoli, Paris", LocalDate.of(1992, 5, 15), Role.CLIENT
        );
        jitClient.setExternalIssuer(issuer);
        jitClient.setExternalSubject(subject);
        jitClient.setEmailVerified(true);
        jitClient.setEnabled(true);

        User saved = userRepository.saveAndFlush(jitClient);
        assertThat(saved.getId()).isNotNull();
        assertThat(saved.getPassword()).isNull();
        assertThat(saved.getPublicId()).isNotNull();
        assertThat(saved.getPublicId().version()).isEqualTo(7);

        // Verify lookup by (externalIssuer, externalSubject) and by publicId
        assertThat(userRepository.findByExternalIssuerAndExternalSubject(issuer, subject))
                .isPresent()
                .get()
                .extracting(User::getPublicId)
                .isEqualTo(saved.getPublicId());
        assertThat(userRepository.findByPublicId(saved.getPublicId())).isPresent();

        // 2. Duplicate (external_issuer, external_subject) MUST fail uq_app_user_external_identity
        User duplicateIdpUser = new User(
                "Dup", "User", "dup.client@mybooking.local", null,
                "+33612345679", "12 Rue de Rivoli, Paris", LocalDate.of(1993, 6, 20), Role.CLIENT
        );
        duplicateIdpUser.setExternalIssuer(issuer);
        duplicateIdpUser.setExternalSubject(subject);

        assertThatThrownBy(() -> userRepository.saveAndFlush(duplicateIdpUser))
                .isInstanceOf(DataIntegrityViolationException.class);

        // 3. Asymmetric pair (external_issuer set, external_subject NULL) MUST fail chk_app_user_external_identity_pair
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO auth.app_user (public_id, first_name, last_name, email, phone, address, birth_date, role, external_issuer, external_subject) " +
                "VALUES (gen_random_uuid(), 'Half', 'Linked', 'half1@mybooking.local', '+33600000001', 'Addr', '1990-01-01', 'CLIENT', ?, NULL)",
                issuer
        )).isInstanceOf(DataIntegrityViolationException.class);

        // 4. Blank whitespace external_subject MUST fail chk_app_user_external_identity_pair
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO auth.app_user (public_id, first_name, last_name, email, phone, address, birth_date, role, external_issuer, external_subject) " +
                "VALUES (gen_random_uuid(), 'Blank', 'Sub', 'half2@mybooking.local', '+33600000002', 'Addr', '1990-01-01', 'CLIENT', ?, '   ')",
                issuer
        )).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("IDP-T04..T05: Dual-key entities persist UUIDv7 publicId, enforce uq_<table>_public_id, and enforce ownership-scoped lookups")
    void dualKeyEntities_ShouldAssignUuidV7AndEnforceOwnershipScopedLookups() {
        User client1 = userRepository.saveAndFlush(new User(
                "Alice", "Guest", "alice.dualkey@mybooking.local", null,
                "+33611111111", "1 Avenue Opera", LocalDate.of(1991, 3, 10), Role.CLIENT
        ));
        User client2 = userRepository.saveAndFlush(new User(
                "Bob", "Peer", "bob.dualkey@mybooking.local", null,
                "+33622222222", "2 Avenue Opera", LocalDate.of(1990, 7, 22), Role.CLIENT
        ));

        Room room = roomRepository.saveAndFlush(new Room(
                "909-UUID", RoomType.DELUXE, 2, new BigDecimal("250.00"), "EUR", RoomStatus.AVAILABLE
        ));
        assertThat(room.getPublicId()).isNotNull();
        assertThat(room.getPublicId().version()).isEqualTo(7);

        Reservation res = reservationRepository.saveAndFlush(new Reservation(
                LocalDate.now().plusDays(10),
                LocalDate.now().plusDays(12),
                2,
                new BigDecimal("500.00"),
                "EUR",
                ReservationStatus.CONFIRMED,
                client1,
                room
        ));
        UUID resPublicId = res.getPublicId();
        assertThat(resPublicId).isNotNull();
        assertThat(resPublicId.version()).isEqualTo(7);

        // Owner lookup succeeds; peer lookup with wrong clientId returns Optional.empty() (T-06 / T-07 BOLA prevention)
        assertThat(reservationRepository.findByPublicIdAndClientId(resPublicId, client1.getId())).isPresent();
        assertThat(reservationRepository.findByPublicIdAndClientId(resPublicId, client2.getId())).isEmpty();

        // Verify the 3 Tier A tables without created_at (LeaveRequest, Shift, Training)
        User empUser = userRepository.findByEmail("employee@example.com").orElseThrow();
        LeaveRequest lr = leaveRequestRepository.saveAndFlush(new LeaveRequest(
                empUser, LocalDate.now().plusDays(20), LocalDate.now().plusDays(22), LeaveRequestStatus.PENDING, "Annual leave"
        ));
        Shift shift = shiftRepository.saveAndFlush(new Shift(
                empUser, LocalDateTime.now().plusDays(1), LocalDateTime.now().plusDays(1).plusHours(8)
        ));
        Training training = trainingRepository.saveAndFlush(new Training(
                "Fire Safety UUIDv7", LocalDate.now().plusDays(5), LocalDate.now().plusDays(6)
        ));

        assertThat(leaveRequestRepository.findByPublicIdAndEmployeeId(lr.getPublicId(), empUser.getId())).isPresent();
        assertThat(shiftRepository.findByPublicIdAndEmployeeId(shift.getPublicId(), empUser.getId())).isPresent();
        assertThat(trainingRepository.findByPublicId(training.getPublicId())).isPresent();

        // Duplicate public_id on any Tier A table MUST fail uq_<table>_public_id
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO work.training (public_id, title, start_date, end_date) VALUES (?, 'Dup Training', CURRENT_DATE, CURRENT_DATE + 1)",
                training.getPublicId()
        )).isInstanceOf(DataIntegrityViolationException.class);
    }
}
