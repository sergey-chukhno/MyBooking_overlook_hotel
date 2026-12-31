-- ============================================================================
-- P4-W4-T04: Rich Room Media Gallery & Track 4A Sign-Off
-- Flyway Migration: V20
-- Strictly isolated inside schema `room` (zero cross-schema SQL FKs per V14).
-- ============================================================================

-- 1. Enforce at most one active primary photo per room (concurrency-safe partial unique index)
CREATE UNIQUE INDEX IF NOT EXISTS uq_room_photo_single_primary
    ON room.room_photo (room_id)
    WHERE is_primary = TRUE AND is_active = TRUE;

-- 2. Ordered active-gallery lookup index for batched RoomResponseDto.photos hydration
CREATE INDEX IF NOT EXISTS idx_room_photo_room_active_order
    ON room.room_photo (room_id, is_active, display_order, id);

-- 3. Idempotently seed curated 3-photo local alpine galleries for default Property #1 suites
--    Uses valid RFC 9562 UUIDv7 public_ids and local /images/hotel/*.jpg assets only (zero hotlinks).
--    Safe on empty DBs (FlywaySchemaValidationIT) because each INSERT guards on room existence.

-- Suite 101 (DELUXE)
INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000001'::uuid, r.id,
       '/images/hotel/suite-deluxe.jpg', 'Alpine Deluxe Suite king bedroom with panoramic mountain views', 1, TRUE, TRUE, 'STANDARD', 'suite-deluxe.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '101'
  AND NOT EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.room_id = r.id)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000002'::uuid, r.id,
       '/images/hotel/hero-overlook.jpg', 'Overlook alpine lodge vista seen from the west terrace', 2, FALSE, TRUE, 'VIEW', 'hero-overlook.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '101'
  AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000001'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000003'::uuid, r.id,
       '/images/hotel/event-spa.jpg', 'Private thermal spa access included with Deluxe stays', 3, FALSE, TRUE, 'AMENITY', 'event-spa.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '101'
  AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000001'::uuid)
ON CONFLICT (public_id) DO NOTHING;

-- Suite 204 (FAMILY)
INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000004'::uuid, r.id,
       '/images/hotel/suite-family.jpg', 'Grand Family Suite living quarters with warm timber finishes', 1, TRUE, TRUE, 'STANDARD', 'suite-family.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '204'
  AND NOT EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.room_id = r.id)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000005'::uuid, r.id,
       '/images/hotel/hero-overlook.jpg', 'South-facing alpine ridge panorama at dusk', 2, FALSE, TRUE, 'VIEW', 'hero-overlook.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '204'
  AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000004'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000006'::uuid, r.id,
       '/images/hotel/event-experiences.jpg', 'Evening lounge terrace overlooking the valley', 3, FALSE, TRUE, 'AMENITY', 'event-experiences.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '204'
  AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000004'::uuid)
ON CONFLICT (public_id) DO NOTHING;

-- Room 301 (DOUBLE)
INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000007'::uuid, r.id,
       '/images/hotel/suite-double.jpg', 'Summit View Double room featuring natural stone accents', 1, TRUE, TRUE, 'STANDARD', 'suite-double.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '301'
  AND NOT EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.room_id = r.id)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000008'::uuid, r.id,
       '/images/hotel/hero-overlook.jpg', 'East wing summit view at golden hour', 2, FALSE, TRUE, 'VIEW', 'hero-overlook.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '301'
  AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000007'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000009'::uuid, r.id,
       '/images/hotel/event-spa.jpg', 'Mineral pool and thermal wellness lounge', 3, FALSE, TRUE, 'AMENITY', 'event-spa.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '301'
  AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000007'::uuid)
ON CONFLICT (public_id) DO NOTHING;

-- Suite 402 (FAMILY Penthouse)
INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-00000000000a'::uuid, r.id,
       '/images/hotel/suite-family.jpg', 'Penthouse Family Suite master wing with dual king layout', 1, TRUE, TRUE, 'STANDARD', 'suite-family.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '402'
  AND NOT EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.room_id = r.id)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-00000000000b'::uuid, r.id,
       '/images/hotel/event-experiences.jpg', 'Private penthouse terrace for alpine evenings', 2, FALSE, TRUE, 'EXTERIOR', 'event-experiences.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '402'
  AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-00000000000a'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-00000000000c'::uuid, r.id,
       '/images/hotel/hero-overlook.jpg', 'Panoramic penthouse summit outlook', 3, FALSE, TRUE, 'VIEW', 'hero-overlook.jpg'
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '402'
  AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-00000000000a'::uuid)
ON CONFLICT (public_id) DO NOTHING;
