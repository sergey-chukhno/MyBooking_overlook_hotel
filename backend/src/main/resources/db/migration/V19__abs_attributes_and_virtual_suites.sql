-- ============================================================================
-- P4-W4-T03: Attribute-Based Selling (ABS), Connecting Rooms & Virtual Suites
-- Flyway Migration: V19
-- Strictly isolated inside schema `room` (zero cross-schema SQL FKs per V14).
-- ============================================================================

-- 1. room.room_attribute (Tier A — RFC 9562 UUIDv7 public_id)
CREATE TABLE IF NOT EXISTS room.room_attribute (
    id               BIGSERIAL PRIMARY KEY,
    public_id        UUID NOT NULL,
    code             VARCHAR(64) NOT NULL,
    name             VARCHAR(120) NOT NULL,
    category         VARCHAR(32) NOT NULL,
    supplement_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    currency         VARCHAR(3) NOT NULL DEFAULT 'EUR',
    icon_key         VARCHAR(40),
    active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_room_attribute_code UNIQUE (code),
    CONSTRAINT chk_room_attribute_category CHECK (
        category IN ('VIEW', 'BEDDING', 'OUTDOOR', 'ACCESSIBILITY', 'WELLNESS', 'FAMILY', 'WORKSPACE')
    ),
    CONSTRAINT chk_room_attribute_supplement_price CHECK (supplement_price >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_room_attribute_public_id ON room.room_attribute (public_id);
CREATE INDEX IF NOT EXISTS idx_room_attribute_active_cat ON room.room_attribute (active, category);

-- Seed 10 curated Overlook ABS attributes idempotently with valid RFC 9562 UUIDv7s
INSERT INTO room.room_attribute (public_id, code, name, category, supplement_price, currency, icon_key, active)
VALUES
    ('01900000-0019-7000-8000-000000000001'::uuid, 'ALPINE_VIEW',      'Alpine Panorama View',         'VIEW',          25.00, 'EUR', 'mountain',      TRUE),
    ('01900000-0019-7000-8000-000000000002'::uuid, 'BALCONY',          'Private Terrace Balcony',      'OUTDOOR',       30.00, 'EUR', 'sun',           TRUE),
    ('01900000-0019-7000-8000-000000000003'::uuid, 'FIREPLACE',        'Wood-Burning Fireplace',       'WELLNESS',      35.00, 'EUR', 'flame',         TRUE),
    ('01900000-0019-7000-8000-000000000004'::uuid, 'KING_BED',         'Signature King Bed',           'BEDDING',        0.00, 'EUR', 'bed-double',    TRUE),
    ('01900000-0019-7000-8000-000000000005'::uuid, 'SOFA_BED',         'Convertible Sofa Bed',         'FAMILY',        20.00, 'EUR', 'sofa',          TRUE),
    ('01900000-0019-7000-8000-000000000006'::uuid, 'RAIN_SHOWER',      'Walk-In Rain Shower',          'WELLNESS',       0.00, 'EUR', 'droplets',      TRUE),
    ('01900000-0019-7000-8000-000000000007'::uuid, 'STEP_FREE_ACCESS', 'Step-Free Accessible Suite',   'ACCESSIBILITY',  0.00, 'EUR', 'accessibility', TRUE),
    ('01900000-0019-7000-8000-000000000008'::uuid, 'CONNECTING_DOOR',  'Interior Connecting Door',     'FAMILY',         0.00, 'EUR', 'door-open',     TRUE),
    ('01900000-0019-7000-8000-000000000009'::uuid, 'DEEP_SOAKING_TUB', 'Deep Stone Soaking Tub',       'WELLNESS',      25.00, 'EUR', 'bath',          TRUE),
    ('01900000-0019-7000-8000-00000000000a'::uuid, 'ESPRESSO_BAR',     'Artisan Espresso & Work Desk', 'WORKSPACE',     10.00, 'EUR', 'coffee',        TRUE)
ON CONFLICT (code) DO NOTHING;

-- 2. room.room_attribute_assignment (Tier B — composite PK, intra-schema FKs only)
CREATE TABLE IF NOT EXISTS room.room_attribute_assignment (
    room_id      BIGINT NOT NULL REFERENCES room.room (id) ON DELETE CASCADE,
    attribute_id BIGINT NOT NULL REFERENCES room.room_attribute (id) ON DELETE CASCADE,
    PRIMARY KEY (room_id, attribute_id)
);

CREATE INDEX IF NOT EXISTS idx_room_attr_assign_attr ON room.room_attribute_assignment (attribute_id);

-- 3. room.room_connection (Tier B — canonical undirected adjacency within same property)
CREATE TABLE IF NOT EXISTS room.room_connection (
    id              BIGSERIAL PRIMARY KEY,
    property_id     BIGINT NOT NULL REFERENCES room.property (id),
    room_a_id       BIGINT NOT NULL REFERENCES room.room (id) ON DELETE CASCADE,
    room_b_id       BIGINT NOT NULL REFERENCES room.room (id) ON DELETE CASCADE,
    connection_type VARCHAR(32) NOT NULL DEFAULT 'INTERIOR_DOOR',
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_room_connection_order CHECK (room_a_id < room_b_id),
    CONSTRAINT uq_room_connection_pair UNIQUE (room_a_id, room_b_id),
    CONSTRAINT chk_room_connection_type CHECK (
        connection_type IN ('INTERIOR_DOOR', 'ADJACENT_BALCONY', 'SHARED_FOYER')
    )
);

CREATE INDEX IF NOT EXISTS idx_room_connection_property ON room.room_connection (property_id);
CREATE INDEX IF NOT EXISTS idx_room_connection_room_a ON room.room_connection (room_a_id);
CREATE INDEX IF NOT EXISTS idx_room_connection_room_b ON room.room_connection (room_b_id);

-- 4. room.virtual_suite (Tier A — RFC 9562 UUIDv7 public_id)
CREATE TABLE IF NOT EXISTS room.virtual_suite (
    id          BIGSERIAL PRIMARY KEY,
    public_id   UUID NOT NULL,
    property_id BIGINT NOT NULL REFERENCES room.property (id),
    code        VARCHAR(32) NOT NULL,
    name        VARCHAR(150) NOT NULL,
    description VARCHAR(500),
    price       NUMERIC(10, 2) NOT NULL,
    currency    VARCHAR(3) NOT NULL DEFAULT 'EUR',
    capacity    INTEGER NOT NULL,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_virtual_suite_property_code UNIQUE (property_id, code),
    CONSTRAINT chk_virtual_suite_price CHECK (price > 0),
    CONSTRAINT chk_virtual_suite_capacity CHECK (capacity >= 1 AND capacity <= 30)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_virtual_suite_public_id ON room.virtual_suite (public_id);
CREATE INDEX IF NOT EXISTS idx_virtual_suite_property_active ON room.virtual_suite (property_id, active);

-- 5. room.virtual_suite_component (Tier B — composite PK, intra-schema FKs only)
CREATE TABLE IF NOT EXISTS room.virtual_suite_component (
    virtual_suite_id BIGINT NOT NULL REFERENCES room.virtual_suite (id) ON DELETE CASCADE,
    room_id          BIGINT NOT NULL REFERENCES room.room (id) ON DELETE CASCADE,
    PRIMARY KEY (virtual_suite_id, room_id)
);

CREATE INDEX IF NOT EXISTS idx_virtual_suite_comp_room ON room.virtual_suite_component (room_id);
