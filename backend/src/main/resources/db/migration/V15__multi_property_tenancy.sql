-- ============================================================================
-- P4-W2-T01: Multi-Property Tenancy Schema (V15)
-- ============================================================================
-- 1. Creates room.property (Tier A UUIDv7) and seeds default Property #1
--    ("Overlook Flagship", code = 'OVLK-01').
-- 2. Creates work.employee_property_assignment (indexed soft-references,
--    ZERO cross-schema SQL FKs obeying V14) and assigns seeded staff/admin
--    users to Property #1.
-- 3. Adds property_id BIGINT NOT NULL DEFAULT 1 (indexed) to core operational
--    tables: room.room, room.installation, booking.reservation, event.event,
--    work.employee_task, work.shift.
-- ============================================================================

-- 1. room.property (Tier A — RFC 9562 UUIDv7 external public_id)
CREATE TABLE IF NOT EXISTS room.property (
    id           BIGSERIAL PRIMARY KEY,
    public_id    UUID NOT NULL,
    code         VARCHAR(32) NOT NULL,
    name         VARCHAR(150) NOT NULL,
    brand        VARCHAR(100) NOT NULL DEFAULT 'Overlook Collection',
    timezone     VARCHAR(64) NOT NULL DEFAULT 'Europe/Paris',
    currency     VARCHAR(3) NOT NULL DEFAULT 'EUR',
    address      VARCHAR(255) NOT NULL,
    country_code VARCHAR(2) NOT NULL DEFAULT 'FR',
    active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_property_code UNIQUE (code)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_property_public_id ON room.property (public_id);
CREATE INDEX IF NOT EXISTS idx_property_active ON room.property (active);

-- Seed default flagship property (id = 1) with deterministic RFC 9562 UUIDv7
INSERT INTO room.property (id, public_id, code, name, brand, timezone, currency, address, country_code, active)
VALUES (
    1,
    '01900000-0001-7000-8000-000000000001'::uuid,
    'OVLK-01',
    'Overlook Flagship Hotel',
    'Overlook Collection',
    'Europe/Paris',
    'EUR',
    '1 Place Vendome, 75001 Paris, France',
    'FR',
    TRUE
)
ON CONFLICT (code) DO NOTHING;

SELECT setval(
    pg_get_serial_sequence('room.property', 'id'),
    COALESCE((SELECT MAX(id) FROM room.property), 1),
    true
);

-- 2. work.employee_property_assignment (ZERO cross-schema SQL FKs per V14)
CREATE TABLE IF NOT EXISTS work.employee_property_assignment (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT NOT NULL,
    property_id BIGINT NOT NULL,
    is_primary  BOOLEAN NOT NULL DEFAULT FALSE,
    assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_employee_property_assignment UNIQUE (user_id, property_id)
);

CREATE INDEX IF NOT EXISTS idx_emp_prop_assign_user ON work.employee_property_assignment (user_id);
CREATE INDEX IF NOT EXISTS idx_emp_prop_assign_property ON work.employee_property_assignment (property_id);

-- Backfill assignments for all existing non-CLIENT users to default Property #1
INSERT INTO work.employee_property_assignment (user_id, property_id, is_primary)
SELECT u.id, 1, TRUE
FROM auth.app_user u
WHERE u.role <> 'CLIENT'
ON CONFLICT (user_id, property_id) DO NOTHING;

-- 3. Add property_id scoping to core operational tables (backfilled to Property #1)
ALTER TABLE room.room ADD COLUMN IF NOT EXISTS property_id BIGINT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_room_property_id ON room.room (property_id);

ALTER TABLE room.installation ADD COLUMN IF NOT EXISTS property_id BIGINT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_installation_property_id ON room.installation (property_id);

ALTER TABLE booking.reservation ADD COLUMN IF NOT EXISTS property_id BIGINT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_reservation_property_id ON booking.reservation (property_id);

ALTER TABLE event.event ADD COLUMN IF NOT EXISTS property_id BIGINT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_event_property_id ON event.event (property_id);

ALTER TABLE work.employee_task ADD COLUMN IF NOT EXISTS property_id BIGINT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_employee_task_property_id ON work.employee_task (property_id);

ALTER TABLE work.shift ADD COLUMN IF NOT EXISTS property_id BIGINT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_shift_property_id ON work.shift (property_id);
