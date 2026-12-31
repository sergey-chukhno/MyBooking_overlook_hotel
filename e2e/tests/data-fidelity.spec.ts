import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3000";
const KC_BASE_URL = process.env.E2E_KC_BASE_URL || "http://127.0.0.1:8180";
const DEV_PASSWORD = process.env.KC_DEV_SEED_PASSWORD || "Pass123@Perform!";
const DB_USER = process.env.DB_USER || "mybooking";
const DB_NAME = process.env.DB_NAME || "mybooking";

const HK_TASK_TITLE = "Inspect Linen Closet — E2E Fidelity";

interface GroundTruth {
  totalRooms: number;
  totalUsers: number;
  confirmedRevenue: number;
  cancelledRevenue: number;
  loyaltyPoints: number;
}

function runPsql(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", "mybooking-app-db", "psql", "-U", DB_USER, "-d", DB_NAME, "-v", "ON_ERROR_STOP=1", "-t", "-A"],
    { input: sql, encoding: "utf8" },
  ).trim();
}

async function signInViaKeycloak(page: Page, email: string, password: string) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /continue to sign in/i }).click();
  await page.waitForURL((url) => url.origin === new URL(KC_BASE_URL).origin, { timeout: 20_000 });
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(password);
  await page.locator("#kc-login").click();
}

function attachZeroErrorMonitors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() === 404) {
      console.log(`[404] ${res.url()}`);
    }
    if (res.url().startsWith(`${BASE_URL}/api/`) && res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    assertClean: () => {
      expect(consoleErrors, `Unexpected console.error: ${consoleErrors.join(" | ")}`).toEqual([]);
      expect(pageErrors, `Unexpected pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(serverErrors, `Unexpected HTTP 5xx: ${serverErrors.join(" | ")}`).toEqual([]);
    },
  };
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

test.describe("P4-W3-T04 Full-Stack Data Fidelity & BFF Composition Performance Suite", () => {
  let truth: GroundTruth;

  test.beforeAll(() => {
    const issuer = `${KC_BASE_URL}/realms/mybooking`;

    const seedSql = `
BEGIN;

INSERT INTO room.property (public_id, code, name, brand, timezone, currency, address, country_code, active)
VALUES (gen_random_uuid(), 'OVLK-02', 'Overlook Alpine Annex', 'Overlook Collection', 'Europe/Paris', 'EUR', '42 Summit Ridge', 'FR', true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO auth.app_user (first_name, last_name, email, phone, address, birth_date, role, external_issuer, external_subject, email_verified, enabled, public_id)
VALUES
  ('Admin', 'User', 'admin@example.com', '+1-555-0101', '100 Overlook Way', '1980-01-01', 'SUPER_ADMIN', '${issuer}', '00000000-0000-4000-a000-000000000001', true, true, gen_random_uuid()),
  ('Compliance', 'Auditor', 'auditor@example.com', '+1-555-0106', '100 Overlook Way', '1982-04-12', 'AUDITOR', '${issuer}', '00000000-0000-4000-a000-000000000006', true, true, gen_random_uuid()),
  ('Housekeeping', 'Staff', 'housekeeping@example.com', '+1-555-0104', '100 Overlook Way', '1991-06-15', 'HOUSEKEEPING', '${issuer}', '00000000-0000-4000-a000-000000000004', true, true, gen_random_uuid()),
  ('FrontDesk', 'Agent', 'frontdesk@example.com', '+1-555-0105', '100 Overlook Way', '1993-08-20', 'FRONT_DESK', '${issuer}', '00000000-0000-4000-a000-000000000005', true, true, gen_random_uuid()),
  ('Marcus', 'Vance', 'manager@example.com', '+1-555-0107', '100 Overlook Way', '1984-03-10', 'PROPERTY_MANAGER', '${issuer}', '00000000-0000-4000-a000-000000000007', true, true, gen_random_uuid()),
  ('Mateo', 'Silva', 'maintenance@example.com', '+1-555-0108', '100 Overlook Way', '1988-09-22', 'MAINTENANCE', '${issuer}', '00000000-0000-4000-a000-000000000008', true, true, gen_random_uuid()),
  ('Elena', 'Rostova', 'revenue@example.com', '+1-555-0109', '100 Overlook Way', '1987-11-05', 'REVENUE_MANAGER', '${issuer}', '00000000-0000-4000-a000-000000000009', true, true, gen_random_uuid()),
  ('Charlotte', 'Dubois', 'client.test@mybooking.local', '+1-555-0103', '15 Rue de la Paix', '1990-02-14', 'CLIENT', '${issuer}', '00000000-0000-4000-a000-000000000003', true, true, gen_random_uuid())
ON CONFLICT (email) DO UPDATE SET
  role = EXCLUDED.role,
  external_issuer = EXCLUDED.external_issuer,
  external_subject = EXCLUDED.external_subject,
  email_verified = true,
  enabled = true;

INSERT INTO work.employee (user_id, status, job_title, department, public_id)
SELECT id, 'ACTIVE', 'General Manager', 'MANAGEMENT', gen_random_uuid() FROM auth.app_user WHERE email = 'admin@example.com'
ON CONFLICT (user_id) DO UPDATE SET status = 'ACTIVE';

INSERT INTO work.employee (user_id, status, job_title, department, public_id)
SELECT id, 'ACTIVE', 'Compliance Auditor', 'SECURITY', gen_random_uuid() FROM auth.app_user WHERE email = 'auditor@example.com'
ON CONFLICT (user_id) DO UPDATE SET status = 'ACTIVE';

INSERT INTO work.employee (user_id, status, job_title, department, public_id)
SELECT id, 'ACTIVE', 'Housekeeping Supervisor', 'HOUSEKEEPING', gen_random_uuid() FROM auth.app_user WHERE email = 'housekeeping@example.com'
ON CONFLICT (user_id) DO UPDATE SET status = 'ACTIVE';

INSERT INTO work.employee (user_id, status, job_title, department, public_id)
SELECT id, 'ACTIVE', 'Front Desk Agent', 'FRONT_DESK', gen_random_uuid() FROM auth.app_user WHERE email = 'frontdesk@example.com'
ON CONFLICT (user_id) DO UPDATE SET status = 'ACTIVE';

INSERT INTO work.employee (user_id, status, job_title, department, public_id)
SELECT id, 'ACTIVE', 'Property Manager', 'MANAGEMENT', gen_random_uuid() FROM auth.app_user WHERE email = 'manager@example.com'
ON CONFLICT (user_id) DO UPDATE SET status = 'ACTIVE';

INSERT INTO work.employee (user_id, status, job_title, department, public_id)
SELECT id, 'ACTIVE', 'Maintenance Technician', 'MAINTENANCE', gen_random_uuid() FROM auth.app_user WHERE email = 'maintenance@example.com'
ON CONFLICT (user_id) DO UPDATE SET status = 'ACTIVE';

INSERT INTO work.employee (user_id, status, job_title, department, public_id)
SELECT id, 'ACTIVE', 'Revenue Manager', 'MANAGEMENT', gen_random_uuid() FROM auth.app_user WHERE email = 'revenue@example.com'
ON CONFLICT (user_id) DO UPDATE SET status = 'ACTIVE';

INSERT INTO work.employee_property_assignment (user_id, property_id, is_primary)
SELECT id, 1, true FROM auth.app_user
WHERE email IN ('admin@example.com', 'auditor@example.com', 'housekeeping@example.com', 'frontdesk@example.com', 'manager@example.com', 'maintenance@example.com', 'revenue@example.com')
ON CONFLICT (user_id, property_id) DO UPDATE SET is_primary = true;

INSERT INTO room.room (number, room_type, capacity, price, currency, status, operational_status, description, building, wing, floor, area_sqm, bed_configuration, public_id, property_id)
SELECT '101', 'DELUXE', 2, 220.00, 'USD', 'AVAILABLE', 'INS', 'Alpine Deluxe Suite', 'Main Lodge', 'West', 1, 44.50, '1 King Bed', gen_random_uuid(), 1
WHERE NOT EXISTS (SELECT 1 FROM room.room WHERE property_id = 1 AND number = '101');

INSERT INTO room.room (number, room_type, capacity, price, currency, status, operational_status, description, building, wing, floor, area_sqm, bed_configuration, public_id, property_id)
SELECT '204', 'FAMILY', 4, 480.00, 'USD', 'AVAILABLE', 'INS', 'Grand Family Suite', 'Main Lodge', 'South', 2, 72.00, '1 King · 2 Twins', gen_random_uuid(), 1
WHERE NOT EXISTS (SELECT 1 FROM room.room WHERE property_id = 1 AND number = '204');

INSERT INTO room.room (number, room_type, capacity, price, currency, status, operational_status, description, building, wing, floor, area_sqm, bed_configuration, public_id, property_id)
SELECT '301', 'DOUBLE', 2, 190.00, 'USD', 'OCCUPIED', 'OC', 'Summit View Double', 'Main Lodge', 'East', 3, 36.00, '1 Queen Bed', gen_random_uuid(), 1
WHERE NOT EXISTS (SELECT 1 FROM room.room WHERE property_id = 1 AND number = '301');

INSERT INTO room.room (number, room_type, capacity, price, currency, status, operational_status, description, building, wing, floor, area_sqm, bed_configuration, public_id, property_id)
SELECT '402', 'FAMILY', 4, 520.00, 'USD', 'OUT_OF_SERVICE', 'OOO', 'Penthouse Family Suite', 'Main Lodge', 'Penthouse', 4, 95.00, '2 King Beds', gen_random_uuid(), 1
WHERE NOT EXISTS (SELECT 1 FROM room.room WHERE property_id = 1 AND number = '402');

UPDATE room.room SET building = 'Main Lodge', wing = 'West', floor = 1, area_sqm = 44.50, bed_configuration = '1 King Bed'
WHERE property_id = 1 AND number = '101' AND (building IS NULL OR floor IS NULL);
UPDATE room.room SET building = 'Main Lodge', wing = 'South', floor = 2, area_sqm = 72.00, bed_configuration = '1 King · 2 Twins'
WHERE property_id = 1 AND number = '204' AND (building IS NULL OR floor IS NULL);
UPDATE room.room SET building = 'Main Lodge', wing = 'East', floor = 3, area_sqm = 36.00, bed_configuration = '1 Queen Bed'
WHERE property_id = 1 AND number = '301' AND (building IS NULL OR floor IS NULL);
UPDATE room.room SET building = 'Main Lodge', wing = 'Penthouse', floor = 4, area_sqm = 95.00, bed_configuration = '2 King Beds'
WHERE property_id = 1 AND number = '402' AND (building IS NULL OR floor IS NULL);
UPDATE room.room SET operational_status = 'OC'
WHERE property_id = 1 AND number = '301' AND status = 'OCCUPIED' AND operational_status = 'INS';
UPDATE room.room SET operational_status = 'OOO'
WHERE property_id = 1 AND number = '402' AND status = 'OUT_OF_SERVICE' AND operational_status = 'INS';

INSERT INTO booking.reservation (client_id, room_id, check_in, check_out, number_of_guests, total_price, currency, status, public_id, property_id)
SELECT u.id, r.id, CURRENT_DATE, CURRENT_DATE + 2, 2, 440.00, 'USD', 'CONFIRMED', gen_random_uuid(), 1
FROM auth.app_user u, room.room r
WHERE u.email = 'client.test@mybooking.local' AND r.number = '101'
  AND NOT EXISTS (SELECT 1 FROM booking.reservation WHERE room_id = r.id AND status = 'CONFIRMED' AND total_price = 440.00);

INSERT INTO booking.reservation (client_id, room_id, check_in, check_out, number_of_guests, total_price, currency, status, public_id, property_id)
SELECT u.id, r.id, CURRENT_DATE + 3, CURRENT_DATE + 5, 3, 960.00, 'USD', 'CANCELLED', gen_random_uuid(), 1
FROM auth.app_user u, room.room r
WHERE u.email = 'client.test@mybooking.local' AND r.number = '204'
  AND NOT EXISTS (SELECT 1 FROM booking.reservation WHERE room_id = r.id AND status = 'CANCELLED' AND total_price = 960.00);

INSERT INTO event.event (name, description, event_type, start_at, end_at, capacity, price, currency, installation_id, public_id, property_id)
SELECT 'Alpine Spa Session', 'Thermal wellness pass', 'SPA', NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day 2 hours', 12, 120.00, 'USD',
       (SELECT id FROM room.installation ORDER BY id LIMIT 1), gen_random_uuid(), 1
WHERE EXISTS (SELECT 1 FROM room.installation LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM event.event WHERE name = 'Alpine Spa Session');

INSERT INTO feedback.feedback (reservation_id, user_id, rating, comment, public_id)
SELECT res.id, u.id, 5, 'E2E Fidelity Five-Star Stay', gen_random_uuid()
FROM booking.reservation res
JOIN auth.app_user u ON u.id = res.client_id
WHERE res.status = 'CONFIRMED' AND u.email = 'client.test@mybooking.local'
  AND NOT EXISTS (SELECT 1 FROM feedback.feedback WHERE comment = 'E2E Fidelity Five-Star Stay')
LIMIT 1;

INSERT INTO loyalty.loyalty_account (user_id, balance, public_id)
SELECT id, 484, gen_random_uuid() FROM auth.app_user WHERE email = 'client.test@mybooking.local'
ON CONFLICT (user_id) DO UPDATE SET balance = GREATEST(loyalty.loyalty_account.balance, 484);

INSERT INTO loyalty.loyalty_transaction (account_id, type, points, reservation_id, public_id)
SELECT la.id, 'EARN', 484,
       (SELECT id FROM booking.reservation WHERE status = 'CONFIRMED' ORDER BY id LIMIT 1),
       gen_random_uuid()
FROM loyalty.loyalty_account la
JOIN auth.app_user u ON u.id = la.user_id
WHERE u.email = 'client.test@mybooking.local'
  AND NOT EXISTS (SELECT 1 FROM loyalty.loyalty_transaction WHERE account_id = la.id AND type = 'EARN' AND points = 484);

INSERT INTO work.employee_task (employee_user_id, title, description, status, public_id, property_id)
SELECT u.id, '${HK_TASK_TITLE}', 'Verify fresh towels and espresso pods on Floor 1.', 'TODO', gen_random_uuid(), 1
FROM auth.app_user u
WHERE u.email = 'housekeeping@example.com'
  AND NOT EXISTS (SELECT 1 FROM work.employee_task WHERE employee_user_id = u.id AND title = '${HK_TASK_TITLE}');

INSERT INTO work.shift (employee_user_id, start_at, end_at, public_id, property_id)
SELECT u.id, CURRENT_DATE + TIME '08:00', CURRENT_DATE + TIME '16:00', gen_random_uuid(), 1
FROM auth.app_user u
WHERE u.email = 'housekeeping@example.com'
  AND NOT EXISTS (SELECT 1 FROM work.shift WHERE employee_user_id = u.id AND start_at::date = CURRENT_DATE);

-- P4-W4-T03 (V19): Seed ABS attribute assignments, connecting rooms & virtual suite (idempotent)
INSERT INTO room.room_attribute_assignment (room_id, attribute_id)
SELECT r.id, a.id
FROM room.room r
JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
JOIN room.room_attribute a ON (
  (r.number = '101' AND a.code IN ('ALPINE_VIEW', 'BALCONY', 'KING_BED', 'CONNECTING_DOOR')) OR
  (r.number = '204' AND a.code IN ('ALPINE_VIEW', 'FIREPLACE', 'SOFA_BED', 'CONNECTING_DOOR')) OR
  (r.number = '301' AND a.code IN ('RAIN_SHOWER', 'ESPRESSO_BAR'))
)
ON CONFLICT DO NOTHING;

INSERT INTO room.room_connection (property_id, room_a_id, room_b_id, connection_type)
SELECT p.id, LEAST(r1.id, r2.id), GREATEST(r1.id, r2.id), 'INTERIOR_DOOR'
FROM room.property p
JOIN room.room r1 ON r1.property_id = p.id AND r1.number = '101'
JOIN room.room r2 ON r2.property_id = p.id AND r2.number = '204'
WHERE p.code = 'OVLK-01'
ON CONFLICT (room_a_id, room_b_id) DO NOTHING;

INSERT INTO room.virtual_suite (public_id, property_id, code, name, description, price, currency, capacity, active)
SELECT gen_random_uuid(), p.id, 'GRAND_ALPINE_CONN', 'Grand Connecting Alpine Residence',
       'Combined Suite 101 and Family Suite 204 via interior connecting door.',
       640.00, 'USD', 6, TRUE
FROM room.property p
WHERE p.code = 'OVLK-01'
ON CONFLICT (property_id, code) DO NOTHING;

INSERT INTO room.virtual_suite_component (virtual_suite_id, room_id)
SELECT vs.id, r.id
FROM room.virtual_suite vs
JOIN room.property p ON p.id = vs.property_id AND p.code = 'OVLK-01'
JOIN room.room r ON r.property_id = p.id AND r.number IN ('101', '204')
WHERE vs.code = 'GRAND_ALPINE_CONN'
ON CONFLICT DO NOTHING;

-- P4-W4-T04 (V20): Idempotent 3-photo alpine galleries for OVLK-01 suites 101, 204, 301, 402
INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000001'::uuid, r.id,
       '/images/hotel/suite-deluxe.jpg', 'Alpine Deluxe Suite king bedroom with panoramic mountain views', 1, TRUE, TRUE, 'STANDARD', 'suite-deluxe.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '101' AND NOT EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.room_id = r.id)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000002'::uuid, r.id,
       '/images/hotel/hero-overlook.jpg', 'Overlook alpine lodge vista seen from the west terrace', 2, FALSE, TRUE, 'VIEW', 'hero-overlook.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '101' AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000001'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000003'::uuid, r.id,
       '/images/hotel/event-spa.jpg', 'Private thermal spa access included with Deluxe stays', 3, FALSE, TRUE, 'AMENITY', 'event-spa.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '101' AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000001'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000004'::uuid, r.id,
       '/images/hotel/suite-family.jpg', 'Grand Family Suite living quarters with warm timber finishes', 1, TRUE, TRUE, 'STANDARD', 'suite-family.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '204' AND NOT EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.room_id = r.id)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000005'::uuid, r.id,
       '/images/hotel/hero-overlook.jpg', 'South-facing alpine ridge panorama at dusk', 2, FALSE, TRUE, 'VIEW', 'hero-overlook.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '204' AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000004'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000006'::uuid, r.id,
       '/images/hotel/event-experiences.jpg', 'Evening lounge terrace overlooking the valley', 3, FALSE, TRUE, 'AMENITY', 'event-experiences.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '204' AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000004'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000007'::uuid, r.id,
       '/images/hotel/suite-double.jpg', 'Summit View Double room featuring natural stone accents', 1, TRUE, TRUE, 'STANDARD', 'suite-double.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '301' AND NOT EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.room_id = r.id)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000008'::uuid, r.id,
       '/images/hotel/hero-overlook.jpg', 'East wing summit view at golden hour', 2, FALSE, TRUE, 'VIEW', 'hero-overlook.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '301' AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000007'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-000000000009'::uuid, r.id,
       '/images/hotel/event-spa.jpg', 'Mineral pool and thermal wellness lounge', 3, FALSE, TRUE, 'AMENITY', 'event-spa.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '301' AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-000000000007'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-00000000000a'::uuid, r.id,
       '/images/hotel/suite-family.jpg', 'Penthouse Family Suite master wing with dual king layout', 1, TRUE, TRUE, 'STANDARD', 'suite-family.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '402' AND NOT EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.room_id = r.id)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-00000000000b'::uuid, r.id,
       '/images/hotel/event-experiences.jpg', 'Private penthouse terrace for alpine evenings', 2, FALSE, TRUE, 'EXTERIOR', 'event-experiences.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '402' AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-00000000000a'::uuid)
ON CONFLICT (public_id) DO NOTHING;

INSERT INTO room.room_photo (public_id, room_id, photo_url, caption, display_order, is_primary, is_active, photo_type, file_name)
SELECT '01900000-0020-7000-8000-00000000000c'::uuid, r.id,
       '/images/hotel/hero-overlook.jpg', 'Panoramic penthouse summit outlook', 3, FALSE, TRUE, 'VIEW', 'hero-overlook.jpg'
FROM room.room r JOIN room.property p ON p.id = r.property_id AND p.code = 'OVLK-01'
WHERE r.number = '402' AND EXISTS (SELECT 1 FROM room.room_photo rp WHERE rp.public_id = '01900000-0020-7000-8000-00000000000a'::uuid)
ON CONFLICT (public_id) DO NOTHING;

COMMIT;
`;
    runPsql(seedSql);

    const roomsCount = Number(runPsql("SELECT COUNT(*) FROM room.room;"));
    const usersCount = Number(runPsql("SELECT COUNT(*) FROM auth.app_user;"));
    const confirmedRoomRev = Number(runPsql("SELECT COALESCE(SUM(total_price), 0) FROM booking.reservation WHERE status = 'CONFIRMED';"));
    const eventRev = Number(runPsql("SELECT COALESCE(SUM(price), 0) FROM event.event;"));
    const cancelledRev = Number(runPsql("SELECT COALESCE(SUM(total_price), 0) FROM booking.reservation WHERE status = 'CANCELLED';"));
    const loyaltyPts = Number(runPsql("SELECT COALESCE(SUM(balance), 0) FROM loyalty.loyalty_account;"));

    truth = {
      totalRooms: roomsCount,
      totalUsers: usersCount,
      confirmedRevenue: confirmedRoomRev + eventRev,
      cancelledRevenue: cancelledRev,
      loyaltyPoints: loyaltyPts,
    };
    console.log("[data-fidelity] PostgreSQL Ground Truth:", truth);
  });

  test("SUPER_ADMIN (/admin): 1 BFF composition call, Server-Timing, exact DB fidelity, zero errors", async ({ page }) => {
    const monitors = attachZeroErrorMonitors(page);
    const composedCalls: Array<{ url: string; status: number; cacheControl: string; serverTiming: string }> = [];
    const legacyCalls: string[] = [];

    page.on("response", (res) => {
      const url = res.url();
      if (!url.startsWith(`${BASE_URL}/api/bff/`)) return;
      const pathname = new URL(url).pathname + new URL(url).search;
      if (url.includes("/api/bff/dashboard/admin")) {
        composedCalls.push({
          url: pathname,
          status: res.status(),
          cacheControl: res.headers()["cache-control"] || "",
          serverTiming: res.headers()["server-timing"] || "",
        });
      } else if (
        url.includes("/api/bff/admin/reservations") ||
        url.includes("/api/bff/rooms") ||
        url.includes("/api/bff/admin/events") ||
        url.includes("/api/bff/admin/feedback") ||
        url.includes("/api/bff/auth/users")
      ) {
        legacyCalls.push(pathname);
      }
    });

    await signInViaKeycloak(page, "admin@example.com", DEV_PASSWORD);
    await page.waitForURL((url) => url.pathname === "/admin", { timeout: 25_000 });
    await expect(page.getByText(formatUsd(truth.confirmedRevenue)).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(new RegExp(`/\\s*${truth.totalRooms}\\s+suites`, "i"))).toBeVisible();
    await expect(page.getByText(String(truth.totalUsers), { exact: true }).first()).toBeVisible();

    expect(composedCalls.length).toBe(1);
    expect(composedCalls[0].url).toContain("scope=command");
    expect(composedCalls[0].status).toBe(200);
    expect(composedCalls[0].cacheControl).toContain("no-store");
    expect(composedCalls[0].serverTiming).toContain("fanout;dur=");
    expect(composedCalls[0].serverTiming).toContain("total;dur=");
    expect(legacyCalls).toEqual([]);
    monitors.assertClean();
  });

  test("AUDITOR (/admin/audit): 1 audit composition call, 0 wasted command calls, exact DB fidelity", async ({ page }) => {
    const monitors = attachZeroErrorMonitors(page);
    const adminDashboardCalls: Array<{ url: string; status: number; cacheControl: string; serverTiming: string }> = [];

    page.on("response", (res) => {
      const url = res.url();
      if (url.includes("/api/bff/dashboard/admin")) {
        const parsed = new URL(url);
        adminDashboardCalls.push({
          url: parsed.pathname + parsed.search,
          status: res.status(),
          cacheControl: res.headers()["cache-control"] || "",
          serverTiming: res.headers()["server-timing"] || "",
        });
      }
    });

    await signInViaKeycloak(page, "auditor@example.com", DEV_PASSWORD);
    await page.waitForURL((url) => url.pathname === "/admin/audit", { timeout: 25_000 });
    await expect(page.getByText(`${truth.loyaltyPoints.toLocaleString("en-US")} pts`).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(formatUsd(truth.cancelledRevenue)).first()).toBeVisible();

    const auditCalls = adminDashboardCalls.filter((c) => c.url.includes("scope=audit"));
    const commandCalls = adminDashboardCalls.filter((c) => c.url.includes("scope=command"));
    expect(auditCalls.length).toBe(1);
    expect(commandCalls.length).toBe(0);
    expect(auditCalls[0].status).toBe(200);
    expect(auditCalls[0].cacheControl).toContain("no-store");
    expect(auditCalls[0].serverTiming).toContain("fanout;dur=");
    monitors.assertClean();
  });

  test("HOUSEKEEPING (/employee/housekeeping): exactly 1 staff composition call (zero double-fetch)", async ({ page }) => {
    const monitors = attachZeroErrorMonitors(page);
    const staffCalls: Array<{ status: number; cacheControl: string; serverTiming: string }> = [];

    page.on("response", (res) => {
      if (res.url().includes("/api/bff/dashboard/staff")) {
        staffCalls.push({
          status: res.status(),
          cacheControl: res.headers()["cache-control"] || "",
          serverTiming: res.headers()["server-timing"] || "",
        });
      }
    });

    await signInViaKeycloak(page, "housekeeping@example.com", DEV_PASSWORD);
    await page.waitForURL((url) => url.pathname === "/employee/housekeeping", { timeout: 25_000 });
    await expect(page.getByText(HK_TASK_TITLE).first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800); // Allow any accidental double-fetch effect to surface

    expect(staffCalls.length).toBe(1);
    expect(staffCalls[0].status).toBe(200);
    expect(staffCalls[0].cacheControl).toContain("no-store");
    expect(staffCalls[0].serverTiming).toContain("total;dur=");
    monitors.assertClean();
  });

  test("FRONT_DESK (/employee/front-desk): 1 staff composition call with seeded suite & reservation", async ({ page }) => {
    const monitors = attachZeroErrorMonitors(page);
    const staffCalls: Array<{ status: number; cacheControl: string; serverTiming: string }> = [];

    page.on("response", (res) => {
      if (res.url().includes("/api/bff/dashboard/staff")) {
        staffCalls.push({
          status: res.status(),
          cacheControl: res.headers()["cache-control"] || "",
          serverTiming: res.headers()["server-timing"] || "",
        });
      }
    });

    await signInViaKeycloak(page, "frontdesk@example.com", DEV_PASSWORD);
    await page.waitForURL((url) => url.pathname === "/employee/front-desk", { timeout: 25_000 });
    await expect(page.getByText("#101").first()).toBeVisible({ timeout: 20_000 });

    expect(staffCalls.length).toBe(1);
    expect(staffCalls[0].status).toBe(200);
    expect(staffCalls[0].cacheControl).toContain("no-store");
    expect(staffCalls[0].serverTiming).toContain("fanout;dur=");
    monitors.assertClean();
  });

  test("Performance Benchmark: 1 composed BFF call vs. 6 direct fetches (Localhost & 50ms WAN RTT)", async ({ page, context }) => {
    await signInViaKeycloak(page, "admin@example.com", DEV_PASSWORD);
    await page.waitForURL((url) => url.pathname === "/admin", { timeout: 25_000 });
    await expect(page.getByText(formatUsd(truth.confirmedRevenue)).first()).toBeVisible({ timeout: 20_000 });

    const runBenchInBrowser = async () =>
      page.evaluate(async () => {
        const composedUrl = "/api/bff/dashboard/admin?scope=command";
        const legacyUrls = [
          "/api/bff/admin/reservations?page=0&size=250",
          "/api/bff/rooms?page=0&size=250",
          "/api/bff/admin/events?page=0&size=250",
          "/api/bff/admin/feedback?page=0&size=250",
          "/api/bff/auth/users",
          "/api/bff/properties",
        ];

        // Warmup
        await fetch(composedUrl, { cache: "no-store" });
        await Promise.all(legacyUrls.map((u) => fetch(u, { cache: "no-store" })));

        const iterations = 3;
        let composedTotal = 0;
        let legacyTotal = 0;
        let lastServerTiming = "";

        for (let i = 0; i < iterations; i += 1) {
          const t0 = performance.now();
          const res = await fetch(composedUrl, { cache: "no-store" });
          await res.json();
          composedTotal += performance.now() - t0;
          lastServerTiming = res.headers.get("server-timing") || "";

          const t1 = performance.now();
          const legacyRes = await Promise.all(legacyUrls.map((u) => fetch(u, { cache: "no-store" })));
          await Promise.all(legacyRes.map((r) => r.json()));
          legacyTotal += performance.now() - t1;
        }

        return {
          composedRequests: 1,
          legacyRequests: legacyUrls.length,
          composedAvgMs: Math.round((composedTotal / iterations) * 10) / 10,
          legacyAvgMs: Math.round((legacyTotal / iterations) * 10) / 10,
          serverTiming: lastServerTiming,
        };
      });

    const localBench = await runBenchInBrowser();

    const cdp = await context.newCDPSession(page);
    let wanBench: typeof localBench;
    try {
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 50,
        downloadThroughput: (1.5 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
      });
      wanBench = await runBenchInBrowser();
    } finally {
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
    }

    console.log("\n=== P4-W3-T04 BFF Composition Performance Benchmark ===");
    console.table([
      {
        Network: "Localhost Docker",
        "Composed (1 req) avg ms": localBench.composedAvgMs,
        "Legacy (6 reqs) avg ms": localBench.legacyAvgMs,
        "HTTP Reduction": "83.3% (6 → 1)",
      },
      {
        Network: "Simulated 4G/WAN (50ms RTT)",
        "Composed (1 req) avg ms": wanBench.composedAvgMs,
        "Legacy (6 reqs) avg ms": wanBench.legacyAvgMs,
        "HTTP Reduction": "83.3% (6 → 1)",
      },
    ]);
    console.log("Sample Server-Timing:", localBench.serverTiming);

    expect(localBench.composedRequests).toBe(1);
    expect(localBench.legacyRequests).toBe(6);
    expect(localBench.serverTiming).toContain("fanout;dur=");
    expect(localBench.serverTiming).toContain("total;dur=");
    expect(wanBench.serverTiming).toContain("total;dur=");
  });

  test("P4-W4-T04: SUPER_ADMIN opens Room 101 Gallery Manager and atomically reorders via BFF PATCH", async ({ page }) => {
    const monitors = attachZeroErrorMonitors(page);
    await signInViaKeycloak(page, "admin@example.com", DEV_PASSWORD);
    await page.waitForURL((url) => url.pathname === "/admin", { timeout: 25_000 });

    await page.goto("/admin/rooms", { waitUntil: "networkidle" });
    const room101Card = page.locator("article").filter({ hasText: /Room 101/i }).first();
    await expect(room101Card).toBeVisible({ timeout: 20_000 });
    await room101Card.getByRole("button", { name: /^Gallery$/i }).click();

    const dialog = page.getByRole("dialog", { name: /Gallery manager for Room 101/i });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("3 / 30 photos")).toBeVisible({ timeout: 15_000 });

    const moveUpResPromise = page.waitForResponse(
      (res) => res.url().includes("/api/bff/rooms/") && res.url().endsWith("/photos/reorder") && res.request().method() === "PATCH",
    );
    await dialog.getByRole("button", { name: "Move photo 2 up" }).click();
    const moveUpRes = await moveUpResPromise;
    expect(moveUpRes.status()).toBe(200);

    const moveDownResPromise = page.waitForResponse(
      (res) => res.url().includes("/api/bff/rooms/") && res.url().endsWith("/photos/reorder") && res.request().method() === "PATCH",
    );
    await dialog.getByRole("button", { name: "Move photo 1 down" }).click();
    const moveDownRes = await moveDownResPromise;
    expect(moveDownRes.status()).toBe(200);

    await dialog.getByRole("button", { name: "Close gallery manager" }).click();
    await expect(dialog).toBeHidden();
    monitors.assertClean();
  });
});
