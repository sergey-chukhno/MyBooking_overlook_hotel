import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3000";
const KC_BASE_URL = process.env.E2E_KC_BASE_URL || "http://127.0.0.1:8180";
const DEV_PASSWORD = process.env.KC_DEV_SEED_PASSWORD || "Pass123@Perform!";
const DB_USER = process.env.DB_USER || "mybooking";
const DB_NAME = process.env.DB_NAME || "mybooking";

function runPsql(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", "mybooking-app-db", "psql", "-U", DB_USER, "-d", DB_NAME, "-v", "ON_ERROR_STOP=1", "-t", "-A"],
    { input: sql, encoding: "utf8" },
  ).trim();
}

async function signInViaKeycloak(page: Page, email: string, password: string, startPath = "/login") {
  await page.goto(startPath, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /continue to sign in/i }).click();
  await page.waitForURL((url) => url.origin === new URL(KC_BASE_URL).origin, { timeout: 20_000 });
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(password);
  await page.locator("#kc-login").click();
}

function attachZeroErrorMonitors(page: Page, allowUnauthorizedOnProtected = false) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  const unauthorizedErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (allowUnauthorizedOnProtected && text.includes("401")) return;
      consoleErrors.push(text);
    }
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    const url = res.url();
    if (url.startsWith(`${BASE_URL}/api/`) && res.status() >= 500) {
      serverErrors.push(`${res.status()} ${url}`);
    }
    if (!allowUnauthorizedOnProtected && url.startsWith(`${BASE_URL}/api/bff/`) && res.status() === 401) {
      unauthorizedErrors.push(`${res.status()} ${url}`);
    }
  });

  return {
    assertClean: () => {
      expect(consoleErrors, `Unexpected console.error: ${consoleErrors.join(" | ")}`).toEqual([]);
      expect(pageErrors, `Unexpected pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(serverErrors, `Unexpected HTTP 5xx: ${serverErrors.join(" | ")}`).toEqual([]);
      expect(unauthorizedErrors, `Unexpected HTTP 401: ${unauthorizedErrors.join(" | ")}`).toEqual([]);
    },
  };
}

interface CoreWebVitals {
  ttfbMs: number;
  lcpMs: number;
  cls: number;
}

async function measureVitals(page: Page, path: string): Promise<CoreWebVitals> {
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__cwv = { lcp: 0, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          (window as unknown as { __cwv: { lcp: number } }).__cwv.lcp = entry.startTime;
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      // Unsupported browser metric
    }
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>) {
          if (!entry.hadRecentInput) {
            (window as unknown as { __cwv: { cls: number } }).__cwv.cls += entry.value ?? 0;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {
      // Unsupported browser metric
    }
  });

  await page.goto(path, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);

  return page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const cwv = (window as unknown as { __cwv?: { lcp: number; cls: number } }).__cwv ?? { lcp: 0, cls: 0 };
    return {
      ttfbMs: nav ? Math.round((nav.responseStart - nav.requestStart) * 10) / 10 : 0,
      lcpMs: Math.round(cwv.lcp * 10) / 10,
      cls: Math.round(cwv.cls * 10000) / 10000,
    };
  });
}

test.describe("P4-W3-T05 Guest Portal, Security-Hardened PWA & Core Web Vitals", () => {
  let suitePublicId = "";

  test.beforeAll(() => {
    const issuer = `${KC_BASE_URL}/realms/mybooking`;

    const seedSql = `
BEGIN;

INSERT INTO room.property (public_id, code, name, brand, timezone, currency, address, country_code, active)
VALUES (gen_random_uuid(), 'OVLK-02', 'Overlook Alpine Annex', 'Overlook Collection', 'Europe/Paris', 'EUR', '42 Summit Ridge', 'FR', true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO auth.app_user (first_name, last_name, email, phone, address, birth_date, role, external_issuer, external_subject, email_verified, enabled, public_id)
VALUES
  ('Client', 'Test', 'client.test@mybooking.local', '+33123456789', '10 Rue de Rivoli, Paris', '1990-01-01', 'CLIENT', '${issuer}', 'seed-client-sub', true, true, gen_random_uuid())
ON CONFLICT (email) DO UPDATE SET
  phone = COALESCE(NULLIF(auth.app_user.phone, ''), '+33123456789'),
  address = COALESCE(NULLIF(auth.app_user.address, ''), '10 Rue de Rivoli, Paris'),
  birth_date = COALESCE(auth.app_user.birth_date, '1990-01-01'),
  enabled = true;

INSERT INTO room.room (public_id, number, room_type, capacity, price, currency, status, operational_status, description, building, wing, floor, area_sqm, bed_configuration, property_id)
SELECT gen_random_uuid(), v.number, v.room_type, v.capacity, v.price, 'USD', v.status, v.operational_status, v.description,
       v.building, v.wing, v.floor, v.area_sqm, v.bed_configuration,
       (SELECT id FROM room.property WHERE code = 'OVLK-01' LIMIT 1)
FROM (VALUES
  ('101', 'DELUXE', 2, 220.00, 'AVAILABLE', 'INS', 'Alpine Deluxe Suite', 'Main Lodge', 'West', 1, 44.50, '1 King Bed'),
  ('204', 'FAMILY', 4, 480.00, 'AVAILABLE', 'INS', 'Grand Family Suite', 'Main Lodge', 'South', 2, 72.00, '1 King · 2 Twins'),
  ('301', 'DOUBLE', 2, 190.00, 'OCCUPIED', 'OC', 'Summit View Double', 'Main Lodge', 'East', 3, 36.00, '1 Queen Bed'),
  ('402', 'FAMILY', 4, 520.00, 'OUT_OF_SERVICE', 'OOO', 'Penthouse Family Suite', 'Main Lodge', 'Penthouse', 4, 95.00, '2 King Beds')
) AS v(number, room_type, capacity, price, status, operational_status, description, building, wing, floor, area_sqm, bed_configuration)
WHERE NOT EXISTS (
  SELECT 1 FROM room.room r
  WHERE r.property_id = (SELECT id FROM room.property WHERE code = 'OVLK-01' LIMIT 1)
    AND r.number = v.number
);

UPDATE room.room SET building = 'Main Lodge', wing = 'West', floor = 1, area_sqm = 44.50, bed_configuration = '1 King Bed'
WHERE property_id = (SELECT id FROM room.property WHERE code = 'OVLK-01' LIMIT 1) AND number = '101' AND (building IS NULL OR floor IS NULL);
UPDATE room.room SET building = 'Main Lodge', wing = 'South', floor = 2, area_sqm = 72.00, bed_configuration = '1 King · 2 Twins'
WHERE property_id = (SELECT id FROM room.property WHERE code = 'OVLK-01' LIMIT 1) AND number = '204' AND (building IS NULL OR floor IS NULL);
UPDATE room.room SET building = 'Main Lodge', wing = 'East', floor = 3, area_sqm = 36.00, bed_configuration = '1 Queen Bed'
WHERE property_id = (SELECT id FROM room.property WHERE code = 'OVLK-01' LIMIT 1) AND number = '301' AND (building IS NULL OR floor IS NULL);
UPDATE room.room SET building = 'Main Lodge', wing = 'Penthouse', floor = 4, area_sqm = 95.00, bed_configuration = '2 King Beds'
WHERE property_id = (SELECT id FROM room.property WHERE code = 'OVLK-01' LIMIT 1) AND number = '402' AND (building IS NULL OR floor IS NULL);
UPDATE room.room SET operational_status = 'OC'
WHERE property_id = (SELECT id FROM room.property WHERE code = 'OVLK-01' LIMIT 1) AND number = '301' AND status = 'OCCUPIED' AND operational_status = 'INS';
UPDATE room.room SET operational_status = 'OOO'
WHERE property_id = (SELECT id FROM room.property WHERE code = 'OVLK-01' LIMIT 1) AND number = '402' AND status = 'OUT_OF_SERVICE' AND operational_status = 'INS';

INSERT INTO room.installation (public_id, name, installation_type, capacity, currency, hourly_rate, description, property_id)
SELECT gen_random_uuid(), 'Alpine Thermal Spa', 'SPA', 16, 'USD', 60.00, 'Warm limestone indoor mineral pool.',
       (SELECT id FROM room.property ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM room.installation LIMIT 1);

INSERT INTO event.event (public_id, name, description, event_type, start_at, end_at, capacity, price, currency, installation_id, property_id)
SELECT gen_random_uuid(), 'Alpine Spa Session', 'Thermal wellness pass', 'SPA',
       NOW() + INTERVAL '2 days', NOW() + INTERVAL '2 days 2 hours', 12, 120.00, 'USD',
       (SELECT id FROM room.installation ORDER BY id LIMIT 1),
       (SELECT id FROM room.property ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM event.event WHERE name IN ('Alpine Spa Session', 'Thermal Spa Evening'));

INSERT INTO loyalty.loyalty_account (public_id, user_id, balance)
SELECT gen_random_uuid(), u.id, 484
FROM auth.app_user u
WHERE u.email = 'client.test@mybooking.local'
  AND NOT EXISTS (SELECT 1 FROM loyalty.loyalty_account la WHERE la.user_id = u.id);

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

    suitePublicId = runPsql("SELECT public_id FROM room.room WHERE number = '101' LIMIT 1;");
    expect(suitePublicId).toMatch(/^[0-9a-f-]{36}$/i);
  });

  test("Test 1: Anonymous GUEST browses public catalog on Desktop & Mobile (375px) with zero 401s and returnTo preserved", async ({ page }) => {
    const errors = attachZeroErrorMonitors(page);

    // Desktop public discovery
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Refined Suites & Alpine Stays/i })).toBeVisible();
    await expect(page.locator('img[src="/images/hotel/hero-overlook.jpg"]')).toBeVisible();

    await page.goto("/rooms", { waitUntil: "networkidle" });
    await expect(page.getByText(/Suite 101/i).first()).toBeVisible();
    await expect(page.getByText(/Grand Connecting Alpine Residence/i)).toBeVisible();
    const fireplaceChip = page.getByRole("button", { name: /Wood-Burning Fireplace/i });
    await expect(fireplaceChip).toBeVisible();
    await fireplaceChip.click();
    await expect(page.getByText(/Suite 204/i).first()).toBeVisible();
    await expect(page.locator("article").filter({ hasText: /Suite 101/i })).toHaveCount(0);
    await fireplaceChip.click();
    await expect(page.getByText(/Suite 101/i).first()).toBeVisible();
    const brokenImages = await page.evaluate(() =>
      Array.from(document.querySelectorAll("img"))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute("src")),
    );
    expect(brokenImages, `Broken images on /rooms: ${brokenImages.join(", ")}`).toEqual([]);

    // Desktop suite detail verifies ABS features, connecting rooms, virtual suites & multi-photo gallery/lightbox (no internal status leaks)
    await page.goto(`/rooms/${suitePublicId}`, { waitUntil: "networkidle" });
    await expect(page.getByText(/Alpine Panorama View/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: /Connecting rooms/i })).toBeVisible();
    await expect(page.getByText(/Room 204/i)).toBeVisible();
    await expect(page.getByText(/Grand Connecting Alpine Residence/i)).toBeVisible();

    // P4-W4-T04: Gallery counter, thumbnails, keyboard navigation & fullscreen lightbox
    await expect(page.getByText("1 / 3")).toBeVisible();
    const thumbList = page.getByRole("list", { name: "Suite gallery thumbnails" });
    await expect(thumbList.getByRole("listitem")).toHaveCount(3);
    await thumbList.getByRole("listitem").nth(1).click();
    await expect(page.getByText("2 / 3")).toBeVisible();

    await page.getByRole("button", { name: "Expand photo" }).click();
    const lightbox = page.getByRole("dialog", { name: /fullscreen gallery/i });
    await expect(lightbox).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(lightbox.getByText(/3 \/ 3/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(lightbox).toBeHidden();

    const detailBrokenImages = await page.evaluate(() =>
      Array.from(document.querySelectorAll("img"))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute("src")),
    );
    expect(detailBrokenImages, `Broken images on /rooms/${suitePublicId}: ${detailBrokenImages.join(", ")}`).toEqual([]);

    await page.goto("/events", { waitUntil: "networkidle" });
    await expect(page.getByText(/Alpine Spa Session|Thermal Spa Evening/i).first()).toBeVisible();

    // Mobile 375x812 viewport checks
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/rooms", { waitUntil: "networkidle" });
    const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByRole("link", { name: /Suites/i }).click();

    // Filter pill & Vaul filter drawer
    await page.getByRole("button", { name: "Deluxe" }).click();
    await expect(page.getByText(/Suite 101/i).first()).toBeVisible();
    await page.getByRole("button", { name: "Open suite filters" }).click();
    await expect(page.getByText("Filter Suites")).toBeVisible();
    await page.keyboard.press("Escape");

    // Suite detail returnTo preservation & mobile gallery check for anonymous GUEST
    await page.goto(`/rooms/${suitePublicId}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Suite 101/i })).toBeVisible();
    await expect(page.getByText(/^[1-3] \/ 3$/).first()).toBeVisible();
    const mobileBrokenImages = await page.evaluate(() =>
      Array.from(document.querySelectorAll("img"))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute("src")),
    );
    expect(mobileBrokenImages, `Broken mobile images on /rooms/${suitePublicId}: ${mobileBrokenImages.join(", ")}`).toEqual([]);
    await page.getByRole("button", { name: /^Reserve$/i }).click();
    const signInLink = page.getByRole("link", { name: /Sign In to Reserve/i });
    await expect(signInLink).toBeVisible();
    await expect(signInLink).toHaveAttribute(
      "href",
      new RegExp(`returnTo=${encodeURIComponent(`/rooms/${suitePublicId}`)}`),
    );

    errors.assertClean();
  });

  test("Test 2: Authenticated CLIENT verifies stays, loyalty filters, feedback, and profile DTO round-trips", async ({ page }) => {
    const errors = attachZeroErrorMonitors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInViaKeycloak(page, "client.test@mybooking.local", DEV_PASSWORD);
    await page.waitForURL((url) => url.origin === BASE_URL && !url.pathname.startsWith("/login"), { timeout: 20_000 });

    await page.goto("/my-reservations", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /My Stays/i })).toBeVisible();

    await page.goto("/my-events", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /My Event Bookings/i })).toBeVisible();

    await page.goto("/my-loyalty", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Loyalty Ledger/i })).toBeVisible();
    await expect(page.getByText("484").first()).toBeVisible();

    await page.goto("/my-feedback", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /My Reviews/i })).toBeVisible();

    // Verify /profile GET & PUT notification preferences + profile save return 200 OK
    await page.goto("/profile", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Profile & Preferences/i })).toBeVisible();

    const saveProfileResPromise = page.waitForResponse(
      (res) => res.url().includes("/api/bff/auth/profile") && res.request().method() === "PUT",
    );
    await page.getByRole("button", { name: /Save Changes/i }).click();
    const saveProfileRes = await saveProfileResPromise;
    expect(saveProfileRes.status()).toBe(200);

    await page.getByRole("tab", { name: /Notifications/i }).click();
    const savePrefsResPromise = page.waitForResponse(
      (res) => res.url().includes("/api/bff/auth/notification-preferences") && res.request().method() === "PUT",
    );
    await page.getByRole("button", { name: /Save Preferences/i }).click();
    const savePrefsRes = await savePrefsResPromise;
    expect(savePrefsRes.status()).toBe(200);

    errors.assertClean();
  });

  test("Test 3: Security-hardened PWA manifest, active Service Worker & zero PII/API Cache Storage proof", async ({ page }) => {
    const manifestRes = await page.request.get(`${BASE_URL}/manifest.webmanifest`);
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as { display: string; start_url: string; name: string };
    expect(manifest.name).toBe("MyBooking Overlook");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/rooms");

    await page.goto("/rooms", { waitUntil: "networkidle" });
    const swActive = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active && reg.active.scriptURL.endsWith("/sw.js"));
    });
    expect(swActive).toBe(true);

    // Navigate across public and authenticated pages so SW intercepts requests
    await page.goto("/events", { waitUntil: "networkidle" });
    await signInViaKeycloak(page, "client.test@mybooking.local", DEV_PASSWORD);
    await page.waitForURL((url) => url.origin === BASE_URL && !url.pathname.startsWith("/login"), { timeout: 20_000 });
    await page.goto("/my-reservations", { waitUntil: "networkidle" });

    const cachedUrls = await page.evaluate(async () => {
      const keys = await caches.keys();
      const urls: string[] = [];
      for (const name of keys) {
        const cache = await caches.open(name);
        const reqs = await cache.keys();
        for (const req of reqs) urls.push(new URL(req.url).pathname);
      }
      return urls;
    });

    console.log(`[PWA Cache Storage] ${cachedUrls.length} static entries:`, cachedUrls.slice(0, 12));
    expect(cachedUrls).toContain("/offline.html");
    expect(cachedUrls).toContain("/manifest.webmanifest");

    const forbidden = cachedUrls.filter(
      (p) =>
        p.startsWith("/api/") ||
        p === "/rooms" ||
        p === "/events" ||
        p === "/my-reservations" ||
        p.startsWith("/admin"),
    );
    expect(forbidden, `Forbidden cached URLs: ${forbidden.join(", ")}`).toEqual([]);
  });

  test("Test 4: Core Web Vitals baseline (Desktop 1440x900 & Mobile 375x812)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const desktop = await measureVitals(page, "/rooms");

    await page.setViewportSize({ width: 375, height: 812 });
    const mobile = await measureVitals(page, "/rooms");

    console.log(
      `[CWV /rooms] Desktop: TTFB=${desktop.ttfbMs}ms LCP=${desktop.lcpMs}ms CLS=${desktop.cls} | Mobile 375px: TTFB=${mobile.ttfbMs}ms LCP=${mobile.lcpMs}ms CLS=${mobile.cls}`,
    );

    expect(desktop.cls).toBeLessThan(0.1);
    expect(mobile.cls).toBeLessThan(0.1);
    expect(desktop.lcpMs).toBeLessThan(4000);
    expect(mobile.lcpMs).toBeLessThan(4000);
    expect(desktop.ttfbMs).toBeLessThan(1500);
    expect(mobile.ttfbMs).toBeLessThan(1500);
  });
});
