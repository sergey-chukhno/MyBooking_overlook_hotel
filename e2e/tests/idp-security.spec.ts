import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3000";
const KC_BASE_URL = process.env.E2E_KC_BASE_URL || "http://127.0.0.1:8180";
const DEV_PASSWORD = process.env.KC_DEV_SEED_PASSWORD || "Pass123@Perform!";
const CLIENT_EMAIL = "client.test@mybooking.local";
const EMPLOYEE_EMAIL = "employee@example.com";
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || "dev_only_redis_password_change_me";

const JWT_REGEX = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;

async function signInViaKeycloak(page: Page, loginPath: string, buttonName: RegExp, email: string, password: string) {
  await page.goto(loginPath, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: buttonName }).click();
  await page.waitForURL((url) => url.origin === new URL(KC_BASE_URL).origin, { timeout: 20_000 });
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(password);
  await page.locator("#kc-login").click();
}

test.describe("Milestone IdP Full-Stack 5-Network Security Suite (T-01 through T-13)", () => {
  test("T-01: Keycloak rejects legacy ROPC (grant_type=password) with 400", async ({ request }) => {
    const tokenRes = await request.post(`${KC_BASE_URL}/realms/mybooking/protocol/openid-connect/token`, {
      form: {
        grant_type: "password",
        client_id: "mybooking-bff",
        client_secret: process.env.E2E_KC_CLIENT_SECRET_BFF || "e2e_synthetic_bff_client_secret_only",
        username: CLIENT_EMAIL,
        password: DEV_PASSWORD,
      },
    });
    expect(tokenRes.status()).toBe(400);
    const body = await tokenRes.json();
    expect(["unauthorized_client", "unsupported_grant_type"]).toContain(body.error);
  });

  test("T-03: Open-redirect returnTo values are rejected on /api/auth/login and callback replay fails closed", async ({
    request,
  }) => {
    const evilRedirect = await request.get(`${BASE_URL}/api/auth/login?returnTo=https://evil.example/phish`, {
      maxRedirects: 0,
    });
    expect([302, 303, 307]).toContain(evilRedirect.status());
    const loc = evilRedirect.headers()["location"] || "";
    expect(loc.startsWith(`${KC_BASE_URL}/realms/mybooking/`)).toBe(true);
    expect(loc).not.toContain("evil.example");

    const fakeCallback = await request.get(`${BASE_URL}/api/auth/callback?code=fake-code&state=fake-state`, {
      maxRedirects: 0,
    });
    expect([302, 400, 401]).toContain(fakeCallback.status());
    if (fakeCallback.status() === 302) {
      expect(fakeCallback.headers()["location"]).toContain("/login");
    }
  });

  test("T-01, T-02, T-04, T-05, T-06, T-07, T-11, T-12: Full Client PKCE login, Redis encryption, zero XSS token exposure, CSRF, RBAC, SSRF, and logout", async ({
    page,
    context,
  }) => {
    // --- T-01: Client PKCE Login & Case 2 JIT Provisioning ---
    await signInViaKeycloak(page, "/login", /continue to sign in/i, CLIENT_EMAIL, DEV_PASSWORD);
    await page.waitForURL((url) => url.pathname === "/rooms", { timeout: 25_000 });

    // Verify /api/auth/session & /api/bff/auth/me through authenticated browser context
    const sessionRes = await context.request.get(`${BASE_URL}/api/auth/session`);
    expect(sessionRes.status()).toBe(200);
    expect(sessionRes.headers()["cache-control"]).toContain("no-store");
    const sessionJson = await sessionRes.json();
    expect(sessionJson.authenticated).toBe(true);
    expect(typeof sessionJson.csrfToken).toBe("string");
    expect(sessionJson.csrfToken.length).toBeGreaterThanOrEqual(32);
    const csrfToken: string = sessionJson.csrfToken;

    const meRes = await context.request.get(`${BASE_URL}/api/bff/auth/me`);
    expect(meRes.status()).toBe(200);
    expect(meRes.headers()["cache-control"]).toContain("no-store");
    const meJson = await meRes.json();
    expect(meJson.email).toBe(CLIENT_EMAIL);
    expect(meJson.role).toBe("CLIENT");
    expect(meJson.publicId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(meJson.id).toBeUndefined();
    expect(meJson.password).toBeUndefined();
    expect(meJson.externalSubject).toBeUndefined();

    // --- T-02: Hardened Opaque Session Cookie & Zero Plaintext JWTs in Redis ---
    const cookies = await context.cookies(BASE_URL);
    const sidCookie = cookies.find((c) => c.name === "bm_session" || c.name === "__Host-bm_session");
    expect(sidCookie).toBeDefined();
    expect(sidCookie!.httpOnly).toBe(true);
    expect(sidCookie!.sameSite).toBe("Lax");
    expect(sidCookie!.path).toBe("/");
    expect(JWT_REGEX.test(sidCookie!.value)).toBe(false);

    if (process.env.E2E_CHECK_REDIS_DOCKER !== "false") {
      const redisBlob = execFileSync(
        "docker",
        [
          "exec",
          "mybooking-bff-redis",
          "redis-cli",
          "--pass",
          REDIS_PASSWORD,
          "--no-auth-warning",
          "GET",
          `bff:session:${sidCookie!.value}`,
        ],
        { encoding: "utf8" },
      );
      expect(redisBlob.trim().length).toBeGreaterThan(20);
      expect(JWT_REGEX.test(redisBlob)).toBe(false);
      expect(redisBlob).not.toContain("access_token");
      expect(redisBlob).not.toContain("refresh_token");
    }

    // --- T-05: Zero JWTs or Secrets in Browser Storage, Cookies, DOM, __NEXT_DATA__, or RSC Payloads ---
    const browserAudit = await page.evaluate(() => {
      const localEntries = Object.entries(window.localStorage);
      const sessionEntries = Object.entries(window.sessionStorage);
      const docCookie = document.cookie;
      const html = document.documentElement.outerHTML;
      const nextDataEl = document.getElementById("__NEXT_DATA__");
      const nextData = nextDataEl?.textContent || "";
      const rscScripts = Array.from(document.querySelectorAll("script"))
        .map((s) => s.textContent || "")
        .filter((t) => t.includes("__next_f"))
        .join("\n");
      return {
        localStorage: JSON.stringify(localEntries),
        sessionStorage: JSON.stringify(sessionEntries),
        docCookie,
        html,
        nextData,
        rscScripts,
      };
    });

    expect(browserAudit.localStorage).toBe("[]");
    expect(JWT_REGEX.test(browserAudit.localStorage)).toBe(false);
    expect(JWT_REGEX.test(browserAudit.sessionStorage)).toBe(false);
    expect(JWT_REGEX.test(browserAudit.docCookie)).toBe(false);
    expect(browserAudit.docCookie).not.toContain("bm_session");
    expect(JWT_REGEX.test(browserAudit.html)).toBe(false);
    expect(JWT_REGEX.test(browserAudit.nextData)).toBe(false);
    expect(JWT_REGEX.test(browserAudit.rscScripts)).toBe(false);

    // --- T-04: Synchronizer CSRF + Origin Verification on Mutations ---
    const missingCsrf = await context.request.post(`${BASE_URL}/api/bff/client/reservations`, {
      headers: { Origin: BASE_URL },
      data: { roomPublicId: "00000000-0000-7000-8000-000000000001" },
    });
    expect(missingCsrf.status()).toBe(403);

    const forgedCsrf = await context.request.post(`${BASE_URL}/api/bff/client/reservations`, {
      headers: { Origin: BASE_URL, "X-CSRF-Token": "00000000000000000000000000000000" },
      data: { roomPublicId: "00000000-0000-7000-8000-000000000001" },
    });
    expect(forgedCsrf.status()).toBe(403);

    const forgedOrigin = await context.request.post(`${BASE_URL}/api/bff/client/reservations`, {
      headers: { Origin: "https://evil.example", "X-CSRF-Token": csrfToken },
      data: { roomPublicId: "00000000-0000-7000-8000-000000000001" },
    });
    expect(forgedOrigin.status()).toBe(403);

    const logoutNoCsrf = await context.request.post(`${BASE_URL}/api/auth/logout`, {
      headers: { Origin: BASE_URL },
    });
    expect(logoutNoCsrf.status()).toBe(403);

    // --- T-06, T-07, T-08, T-12: RBAC, Anti-Enumeration & Legacy Auth Retirement ---
    const adminUsersRes = await context.request.get(`${BASE_URL}/api/bff/auth/users`);
    expect(adminUsersRes.status()).toBe(403);

    const adminResvRes = await context.request.get(`${BASE_URL}/api/bff/admin/reservations`);
    expect(adminResvRes.status()).toBe(403);

    const integerProbe = await context.request.get(`${BASE_URL}/api/bff/rooms/1`);
    expect(integerProbe.status()).toBe(400);

    const legacyLoginProbe = await context.request.post(`${BASE_URL}/api/bff/auth/login`, {
      headers: { Origin: BASE_URL, "X-CSRF-Token": csrfToken },
      data: { email: CLIENT_EMAIL, password: DEV_PASSWORD },
    });
    expect([403, 404]).toContain(legacyLoginProbe.status());

    // --- T-11: BFF SSRF, Path Traversal & 64 KB Body Cap ---
    const traversalProbe = await context.request.get(`${BASE_URL}/api/bff/..%2factuator/health`);
    expect([400, 403, 404]).toContain(traversalProbe.status());

    const authorityProbe = await context.request.get(`${BASE_URL}/api/bff/@evil.tld`);
    expect([400, 403, 404]).toContain(authorityProbe.status());

    const metadataProbe = await context.request.get(`${BASE_URL}/api/bff//169.254.169.254/latest/meta-data`);
    expect([400, 403, 404]).toContain(metadataProbe.status());

    const oversizedPayload = JSON.stringify({ padding: "A".repeat(70 * 1024) });
    const oversizedRes = await context.request.post(`${BASE_URL}/api/bff/client/reservations`, {
      headers: {
        Origin: BASE_URL,
        "X-CSRF-Token": csrfToken,
        "Content-Type": "application/json",
      },
      data: oversizedPayload,
    });
    expect(oversizedRes.status()).toBe(413);

    // --- Clean CSRF-Protected Logout ---
    const logoutRes = await context.request.post(`${BASE_URL}/api/auth/logout`, {
      headers: { Origin: BASE_URL, "X-CSRF-Token": csrfToken },
    });
    expect(logoutRes.status()).toBe(200);

    const postLogoutSession = await context.request.get(`${BASE_URL}/api/auth/session`);
    expect(postLogoutSession.status()).toBe(200);
    expect((await postLogoutSession.json()).authenticated).toBe(false);
  });

  test("T-01: Case 3 unlinked staff email collision fails closed (403) until explicitly linked", async ({
    page,
    context,
  }) => {
    // Ensure employee@example.com starts unlinked in app-db (fresh Flyway state)
    if (process.env.E2E_CHECK_REDIS_DOCKER !== "false") {
      execFileSync("docker", [
        "exec",
        "mybooking-app-db",
        "psql",
        "-U",
        process.env.DB_USER || "mybooking",
        "-d",
        process.env.DB_NAME || "mybooking",
        "-c",
        "UPDATE auth.app_user SET external_issuer = NULL, external_subject = NULL WHERE email = 'employee@example.com';",
      ]);
    }

    await signInViaKeycloak(page, "/employee/login", /sign in with staff sso/i, EMPLOYEE_EMAIL, DEV_PASSWORD);
    // Callback succeeds with BFF cookie, but /api/bff/auth/me MUST fail closed with 403 (Case 3)
    await page.waitForURL((url) => url.origin === new URL(BASE_URL).origin, { timeout: 25_000 });
    const meBeforeLink = await context.request.get(`${BASE_URL}/api/bff/auth/me`);
    expect(meBeforeLink.status()).toBe(403);

    // Explicitly bind (external_issuer, external_subject) as admin migration does -> now 200 OK
    if (process.env.E2E_CHECK_REDIS_DOCKER !== "false") {
      execFileSync("docker", [
        "exec",
        "mybooking-app-db",
        "psql",
        "-U",
        process.env.DB_USER || "mybooking",
        "-d",
        process.env.DB_NAME || "mybooking",
        "-c",
        `UPDATE auth.app_user SET external_issuer = '${KC_BASE_URL}/realms/mybooking', external_subject = '00000000-0000-4000-a000-000000000002' WHERE email = 'employee@example.com';`,
      ]);
      const meAfterLink = await context.request.get(`${BASE_URL}/api/bff/auth/me`);
      expect(meAfterLink.status()).toBe(200);
      const staffProfile = await meAfterLink.json();
      expect(staffProfile.email).toBe(EMPLOYEE_EMAIL);
      expect(staffProfile.role).toBe("EMPLOYEE");
    }
  });
});
