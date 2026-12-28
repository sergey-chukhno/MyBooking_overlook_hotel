import crypto from "node:crypto";
import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as adminDashboardGet } from "@/app/api/bff/dashboard/admin/route";
import { GET as staffDashboardGet } from "@/app/api/bff/dashboard/staff/route";
import { getBffConfig, resetBffConfigCache } from "@/lib/bff/config";
import { generateCsrfSecret, type SessionPayload } from "@/lib/bff/crypto";
import {
  BffRedisUnavailableError,
  setRedisClientForTest,
  type BffRedisLike,
} from "@/lib/bff/redis";
import { createSession } from "@/lib/bff/session-store";

class CompositionTestRedis implements BffRedisLike {
  readonly strings = new Map<string, { value: string; ttlSeconds?: number }>();
  readonly sets = new Map<string, Set<string>>();
  failReads = false;

  reset() {
    this.strings.clear();
    this.sets.clear();
    this.failReads = false;
  }

  async get(key: string): Promise<string | null> {
    if (this.failReads) throw new BffRedisUnavailableError("simulated redis outage");
    return this.strings.get(key)?.value ?? null;
  }

  async set(key: string, value: string, _ex: "EX", seconds: number): Promise<string | null> {
    if (this.failReads) throw new BffRedisUnavailableError("simulated redis outage");
    this.strings.set(key, { value, ttlSeconds: seconds });
    return "OK";
  }

  async del(...keys: string[]): Promise<number> {
    let deleted = 0;
    for (const k of keys) {
      if (this.strings.delete(k)) deleted += 1;
      if (this.sets.delete(k)) deleted += 1;
    }
    return deleted;
  }

  async expire(key: string, seconds: number): Promise<number> {
    const entry = this.strings.get(key);
    if (entry) {
      entry.ttlSeconds = seconds;
      return 1;
    }
    return this.sets.has(key) ? 1 : 0;
  }

  async sadd(key: string, ...members: string[]): Promise<number> {
    let set = this.sets.get(key);
    if (!set) {
      set = new Set<string>();
      this.sets.set(key, set);
    }
    let added = 0;
    for (const m of members) {
      if (!set.has(m)) {
        set.add(m);
        added += 1;
      }
    }
    return added;
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    const set = this.sets.get(key);
    if (!set) return 0;
    let removed = 0;
    for (const m of members) {
      if (set.delete(m)) removed += 1;
    }
    return removed;
  }

  async call(): Promise<unknown> {
    return "OK";
  }

  async eval(): Promise<unknown> {
    return 1;
  }

  async scan(): Promise<[string, string[]]> {
    return ["0", [...this.strings.keys()]];
  }
}

const APP_ORIGIN = "https://app.mybooking.example";
const OIDC_ISSUER = "https://auth.mybooking.example/realms/mybooking";
const VALID_PROPERTY_UUID = "01950000-0000-7000-8000-000000000001";

interface BackendCall {
  path: string;
  search: string;
  headers: http.IncomingHttpHeaders;
}

let mockBackendServer: Server;
let backendCalls: BackendCall[] = [];
let currentRole = "SUPER_ADMIN";
let failPaths = new Set<string>();
let malformedPaths = new Set<string>();
let delayedPaths = new Map<string, number>();
let customFixtures: Record<string, unknown> = {};
let authMeStatus = 200;

const redis = new CompositionTestRedis();
const originalEnv = { ...process.env };

async function seedSession(accessToken = "tok-test-access"): Promise<string> {
  const config = getBffConfig();
  const now = Date.now();
  const payload: SessionPayload = {
    accessToken,
    refreshToken: "rt-test-refresh",
    idToken: "id-test-token",
    expiresAt: now + 300_000,
    absoluteExpiresAt: now + 3_600_000,
    kcsid: "kc-sid-comp-test",
    sub: "00000000-0000-4000-a000-000000000001",
    csrfSecret: generateCsrfSecret(),
  };
  const { sid } = await createSession(payload, config, redis);
  return `${config.sessionCookieName}=${sid}`;
}

function makeRequest(pathWithQuery: string, opts: { cookie?: string; headers?: Record<string, string> } = {}) {
  const headers = new Headers(opts.headers);
  if (opts.cookie) {
    headers.set("cookie", opts.cookie);
  }
  return new NextRequest(`${APP_ORIGIN}${pathWithQuery}`, { method: "GET", headers });
}

beforeAll(async () => {
  mockBackendServer = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = reqUrl.pathname;
    backendCalls.push({ path: pathname, search: reqUrl.search, headers: req.headers });

    const delay = delayedPaths.get(pathname);
    if (delay && delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    if (pathname === "/api/auth/me") {
      if (authMeStatus !== 200) {
        res.writeHead(authMeStatus, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          publicId: "01950000-0000-7000-8000-000000000010",
          email: "staff@mybooking.example",
          role: currentRole,
        }),
      );
      return;
    }

    if (failPaths.has(pathname)) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "upstream boom" }));
      return;
    }

    if (malformedPaths.has(pathname)) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ content: [{ broken: true }] }));
      return;
    }

    const fixtures: Record<string, unknown> = {
      "/api/admin/reservations": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000101", status: "CONFIRMED", totalPrice: 440 }],
      },
      "/api/rooms": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000201", number: "101", status: "AVAILABLE", roomType: "DELUXE" }],
      },
      "/api/admin/events": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000301", name: "Alpine Spa", eventType: "SPA", price: 120 }],
      },
      "/api/admin/feedback": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000401", rating: 5, comment: "Spotless suite" }],
      },
      "/api/auth/users": [
        { publicId: "01950000-0000-7000-8000-000000000501", email: "admin@example.com", role: "SUPER_ADMIN" },
      ],
      "/api/admin/loyalty/accounts": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000601", balance: 484 }],
      },
      "/api/admin/loyalty/transactions": {
        content: [
          {
            publicId: "01950000-0000-7000-8000-000000000701",
            accountPublicId: "01950000-0000-7000-8000-000000000601",
            userPublicId: "01950000-0000-7000-8000-000000000501",
            type: "EARN",
            points: 484,
            reservationPublicId: null,
          },
        ],
      },
      "/api/properties": [
        { publicId: VALID_PROPERTY_UUID, code: "OVLK-01", name: "Overlook Flagship" },
      ],
      "/api/rooms/employee/search": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000201", number: "101", status: "AVAILABLE" }],
      },
      "/api/employee/reservations/search": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000101", status: "CONFIRMED", totalPrice: 440 }],
      },
      "/api/employee/tasks": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000801", title: "Inspect Suite 204", status: "TODO" }],
      },
      "/api/employee/shifts": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000901", startAt: "2026-12-26T08:00:00Z", endAt: "2026-12-26T16:00:00Z" }],
      },
      "/api/employee/leave-requests": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000a01", status: "PENDING" }],
      },
      "/api/announcements": {
        content: [{ publicId: "01950000-0000-7000-8000-000000000b01", title: "Winter Briefing" }],
      },
    };

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(customFixtures[pathname] ?? fixtures[pathname] ?? { content: [] }));
  });

  await new Promise<void>((resolve) => mockBackendServer.listen(0, "127.0.0.1", () => resolve()));
  const backendPort = (mockBackendServer.address() as AddressInfo).port;

  process.env = {
    ...originalEnv,
    NODE_ENV: "production",
    APP_BASE_URL: APP_ORIGIN,
    BACKEND_INTERNAL_BASE_URL: `http://127.0.0.1:${backendPort}`,
    OIDC_ISSUER,
    OIDC_INTERNAL_BASE_URL: "http://127.0.0.1:9999/realms/mybooking",
    KC_CLIENT_ID: "mybooking-bff",
    KC_CLIENT_SECRET_BFF: "test-secret-comp-suite",
    REDIS_URL: "redis://bff_app:test-pass@bff-redis:6379/0",
    OIDC_TXN_SECRET: crypto.randomBytes(32).toString("base64"),
    BFF_MASTER_KEK_JSON: JSON.stringify({
      activeKeyId: "v1",
      keys: { v1: crypto.randomBytes(32).toString("base64") },
    }),
  };
  resetBffConfigCache();
  setRedisClientForTest(redis);
});

afterAll(async () => {
  setRedisClientForTest(null);
  process.env = originalEnv;
  resetBffConfigCache();
  await new Promise<void>((resolve) => mockBackendServer.close(() => resolve()));
});

beforeEach(() => {
  redis.reset();
  backendCalls = [];
  currentRole = "SUPER_ADMIN";
  failPaths = new Set();
  malformedPaths = new Set();
  delayedPaths = new Map();
  customFixtures = {};
  authMeStatus = 200;
});

describe("BFF Dashboard API Composition (/api/bff/dashboard/*)", () => {
  it("fails closed with 401 and no-store when session cookie is missing or expired", async () => {
    const missingRes = await adminDashboardGet(makeRequest("/api/bff/dashboard/admin?scope=command"));
    expect(missingRes.status).toBe(401);
    expect(missingRes.headers.get("cache-control")).toContain("no-store");

    const config = getBffConfig();
    const expiredRes = await staffDashboardGet(
      makeRequest("/api/bff/dashboard/staff", {
        cookie: `${config.sessionCookieName}=does-not-exist`,
      }),
    );
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.headers.get("cache-control")).toContain("no-store");
  });

  it("fails closed with 503 when Redis session store is unavailable", async () => {
    const cookie = await seedSession();
    redis.failReads = true;

    const res = await adminDashboardGet(makeRequest("/api/bff/dashboard/admin", { cookie }));
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("rejects unauthorized roles with 403 FORBIDDEN_ROLE on admin and staff routes", async () => {
    const cookie = await seedSession();

    currentRole = "CLIENT";
    const clientAdmin = await adminDashboardGet(makeRequest("/api/bff/dashboard/admin", { cookie }));
    expect(clientAdmin.status).toBe(403);
    const clientStaff = await staffDashboardGet(makeRequest("/api/bff/dashboard/staff", { cookie }));
    expect(clientStaff.status).toBe(403);

    currentRole = "HOUSEKEEPING";
    const hkAdmin = await adminDashboardGet(makeRequest("/api/bff/dashboard/admin", { cookie }));
    expect(hkAdmin.status).toBe(403);

    currentRole = "AUDITOR";
    const auditorStaff = await staffDashboardGet(makeRequest("/api/bff/dashboard/staff", { cookie }));
    expect(auditorStaff.status).toBe(403);
  });

  it("forwards Authorization Bearer, sanitized X-Property-Id, and X-Request-Id while stripping browser Cookie", async () => {
    const cookie = await seedSession("tok-bearer-check");
    const reqId = "req-comp-test-12345";

    const res = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", {
        cookie,
        headers: {
          "x-property-id": VALID_PROPERTY_UUID,
          "x-request-id": reqId,
        },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe(reqId);
    expect(res.headers.get("cache-control")).toContain("no-store");

    for (const call of backendCalls) {
      expect(call.headers.authorization).toBe("Bearer tok-bearer-check");
      expect(call.headers["x-property-id"]).toBe(VALID_PROPERTY_UUID);
      expect(call.headers["x-request-id"]).toBe(reqId);
      expect(call.headers.cookie).toBeUndefined();
    }
    const roomsCall = backendCalls.find((c) => c.path === "/api/rooms/employee/search");
    expect(roomsCall).toBeDefined();
    expect(new URLSearchParams(roomsCall!.search).get("propertyPublicId")).toBe(VALID_PROPERTY_UUID);

    backendCalls = [];
    const badPropRes = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", {
        cookie,
        headers: { "x-property-id": "1; DROP TABLE room" },
      }),
    );
    expect(badPropRes.status).toBe(200);
    for (const call of backendCalls) {
      expect(call.headers["x-property-id"]).toBeUndefined();
    }
    const unscopedRoomsCall = backendCalls.find((c) => c.path === "/api/rooms/employee/search");
    expect(unscopedRoomsCall).toBeDefined();
    expect(new URLSearchParams(unscopedRoomsCall!.search).get("propertyPublicId")).toBeNull();

    // Numeric legacy X-Property-Id must NOT be forwarded as UUID propertyPublicId
    backendCalls = [];
    const numericPropRes = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", {
        cookie,
        headers: { "x-property-id": "1" },
      }),
    );
    expect(numericPropRes.status).toBe(200);
    const numericRoomsCall = backendCalls.find((c) => c.path === "/api/rooms/employee/search");
    expect(numericRoomsCall).toBeDefined();
    expect(new URLSearchParams(numericRoomsCall!.search).get("propertyPublicId")).toBeNull();

    // Non-global PROPERTY_MANAGER on admin dashboard must NOT receive propertyPublicId override
    backendCalls = [];
    currentRole = "PROPERTY_MANAGER";
    const pmAdminRes = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", {
        cookie,
        headers: { "x-property-id": VALID_PROPERTY_UUID },
      }),
    );
    expect(pmAdminRes.status).toBe(200);
    const pmRoomsCall = backendCalls.find((c) => c.path === "/api/rooms/employee/search");
    expect(pmRoomsCall).toBeDefined();
    expect(new URLSearchParams(pmRoomsCall!.search).get("propertyPublicId")).toBeNull();

    // Non-global staff must NOT receive propertyPublicId override on /api/rooms/employee/search
    backendCalls = [];
    currentRole = "HOUSEKEEPING";
    const hkStaffRes = await staffDashboardGet(
      makeRequest("/api/bff/dashboard/staff", {
        cookie,
        headers: { "x-property-id": VALID_PROPERTY_UUID },
      }),
    );
    expect(hkStaffRes.status).toBe(200);
    const hkRoomsCall = backendCalls.find((c) => c.path === "/api/rooms/employee/search");
    expect(hkRoomsCall).toBeDefined();
    expect(new URLSearchParams(hkRoomsCall!.search).get("propertyPublicId")).toBeNull();

    // Global SUPER_ADMIN on staff dashboard DOES forward valid UUID propertyPublicId
    backendCalls = [];
    currentRole = "SUPER_ADMIN";
    const adminStaffRes = await staffDashboardGet(
      makeRequest("/api/bff/dashboard/staff", {
        cookie,
        headers: { "x-property-id": VALID_PROPERTY_UUID },
      }),
    );
    expect(adminStaffRes.status).toBe(200);
    const adminStaffRoomsCall = backendCalls.find((c) => c.path === "/api/rooms/employee/search");
    expect(adminStaffRoomsCall).toBeDefined();
    expect(new URLSearchParams(adminStaffRoomsCall!.search).get("propertyPublicId")).toBe(VALID_PROPERTY_UUID);
  });

  it("enforces role-aware fan-out for REVENUE_MANAGER, HOUSEKEEPING, and FRONT_DESK", async () => {
    const cookie = await seedSession();

    // REVENUE_MANAGER analytics: Model A skips events, feedback, loyaltyAccounts
    currentRole = "REVENUE_MANAGER";
    const revRes = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=analytics", { cookie }),
    );
    expect(revRes.status).toBe(200);
    const revJson = await revRes.json();
    expect(revJson.sections.reservations.status).toBe("ok");
    expect(revJson.sections.rooms.status).toBe("ok");
    expect(revJson.sections.events.status).toBe("skipped");
    expect(revJson.sections.feedback.status).toBe("skipped");
    expect(revJson.sections.loyaltyAccounts.status).toBe("skipped");
    const revPaths = backendCalls.map((c) => c.path);
    expect(revPaths).not.toContain("/api/admin/events");
    expect(revPaths).not.toContain("/api/admin/feedback");
    expect(revPaths).not.toContain("/api/admin/loyalty/accounts");

    // HOUSEKEEPING staff: skips employee reservations
    backendCalls = [];
    currentRole = "HOUSEKEEPING";
    const hkRes = await staffDashboardGet(makeRequest("/api/bff/dashboard/staff", { cookie }));
    expect(hkRes.status).toBe(200);
    const hkJson = await hkRes.json();
    expect(hkJson.sections.rooms.status).toBe("ok");
    expect(hkJson.sections.tasks.status).toBe("ok");
    expect(hkJson.sections.reservations.status).toBe("skipped");
    expect(backendCalls.map((c) => c.path)).not.toContain("/api/employee/reservations/search");

    // FRONT_DESK staff: includes employee reservations
    backendCalls = [];
    currentRole = "FRONT_DESK";
    const fdRes = await staffDashboardGet(makeRequest("/api/bff/dashboard/staff", { cookie }));
    expect(fdRes.status).toBe(200);
    const fdJson = await fdRes.json();
    expect(fdJson.sections.reservations.status).toBe("ok");
    expect(fdJson.data.reservations).toHaveLength(1);

    // MAINTENANCE staff: skips employee reservations
    backendCalls = [];
    currentRole = "MAINTENANCE";
    const maintRes = await staffDashboardGet(makeRequest("/api/bff/dashboard/staff", { cookie }));
    expect(maintRes.status).toBe(200);
    const maintJson = await maintRes.json();
    expect(maintJson.sections.rooms.status).toBe("ok");
    expect(maintJson.sections.tasks.status).toBe("ok");
    expect(maintJson.sections.reservations.status).toBe("skipped");

    // PROPERTY_MANAGER command: skips global users and loyalty slices
    backendCalls = [];
    currentRole = "PROPERTY_MANAGER";
    const pmRes = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect(pmRes.status).toBe(200);
    const pmJson = await pmRes.json();
    expect(pmJson.sections.reservations.status).toBe("ok");
    expect(pmJson.sections.rooms.status).toBe("ok");
    expect(pmJson.sections.events.status).toBe("ok");
    expect(pmJson.sections.feedback.status).toBe("ok");
    expect(pmJson.sections.users.status).toBe("skipped");
    expect(pmJson.sections.loyaltyAccounts.status).toBe("skipped");
    expect(pmJson.sections.loyaltyTransactions.status).toBe("skipped");

    // EVENT_COORDINATOR command: fetches strictly events + properties
    backendCalls = [];
    currentRole = "EVENT_COORDINATOR";
    const evRes = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect(evRes.status).toBe(200);
    const evJson = await evRes.json();
    expect(evJson.sections.events.status).toBe("ok");
    expect(evJson.sections.properties.status).toBe("ok");
    expect(evJson.sections.reservations.status).toBe("skipped");
    expect(evJson.sections.rooms.status).toBe("skipped");
    expect(evJson.sections.feedback.status).toBe("skipped");
    expect(evJson.sections.users.status).toBe("skipped");

    // AUDITOR audit: fetches reservations, users, loyaltyAccounts, loyaltyTransactions, properties
    backendCalls = [];
    currentRole = "AUDITOR";
    const audRes = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=audit", { cookie }),
    );
    expect(audRes.status).toBe(200);
    const audJson = await audRes.json();
    expect(audJson.sections.reservations.status).toBe("ok");
    expect(audJson.sections.users.status).toBe("ok");
    expect(audJson.sections.loyaltyAccounts.status).toBe("ok");
    expect(audJson.sections.loyaltyTransactions.status).toBe("ok");
    expect(audJson.data.loyaltyTransactions[0].type).toBe("EARN");
    expect(audJson.sections.rooms.status).toBe("skipped");
    expect(audJson.sections.events.status).toBe("skipped");
    expect(audJson.sections.feedback.status).toBe("skipped");
  });

  it("accepts Jackson null fields, preserves null (never coerces to 0), parses BigDecimal strings, and rejects non-numeric strings", async () => {
    const cookie = await seedSession();
    customFixtures = {
      "/api/admin/feedback": {
        content: [
          {
            publicId: "01950000-0000-7000-8000-000000000402",
            rating: 5,
            comment: null,
            userName: "Guest A",
            replyCount: null,
          },
        ],
      },
      "/api/rooms/employee/search": {
        content: [
          {
            publicId: "01950000-0000-7000-8000-000000000202",
            number: "202",
            status: "AVAILABLE",
            description: null,
            price: null,
          },
        ],
      },
      "/api/admin/reservations": {
        content: [
          {
            publicId: "01950000-0000-7000-8000-000000000102",
            status: "CONFIRMED",
            totalPrice: "440.50",
          },
        ],
      },
    };

    const res = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.sections.feedback.status).toBe("ok");
    expect(json.data.feedback[0].comment).toBeNull();
    expect(json.data.feedback[0].replyCount).toBeNull();
    expect(json.sections.rooms.status).toBe("ok");
    expect(json.data.rooms[0].price).toBeNull();
    expect(json.sections.reservations.status).toBe("ok");
    expect(json.data.reservations[0].totalPrice).toBe(440.5);

    // Non-numeric string must fail closed with SCHEMA_VALIDATION_FAILED
    customFixtures["/api/admin/reservations"] = {
      content: [
        {
          publicId: "01950000-0000-7000-8000-000000000103",
          status: "CONFIRMED",
          totalPrice: "not-a-number",
        },
      ],
    };
    const badRes = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect(badRes.status).toBe(200);
    const badJson = await badRes.json();
    expect(badJson.sections.reservations).toEqual({
      status: "error",
      httpStatus: 502,
      reason: "SCHEMA_VALIDATION_FAILED",
    });
    expect(badJson.data.reservations).toEqual([]);
  });

  it("degrades gracefully on partial upstream 500 without fabricating data", async () => {
    const cookie = await seedSession();
    failPaths.add("/api/admin/events");

    const res = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.sections.reservations.status).toBe("ok");
    expect(json.data.reservations).toHaveLength(1);
    expect(json.sections.events).toEqual({
      status: "error",
      httpStatus: 500,
      reason: "HTTP_500",
    });
    expect(json.data.events).toEqual([]);
  });

  it("rejects malformed upstream payloads via Zod v4 with SCHEMA_VALIDATION_FAILED", async () => {
    const cookie = await seedSession();
    malformedPaths.add("/api/rooms/employee/search");

    const res = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.sections.rooms).toEqual({
      status: "error",
      httpStatus: 502,
      reason: "SCHEMA_VALIDATION_FAILED",
    });
    expect(json.data.rooms).toEqual([]);
    expect(json.sections.users.status).toBe("ok");
  });

  it("executes upstream fan-out in parallel and emits Server-Timing headers", async () => {
    const cookie = await seedSession();
    for (const p of [
      "/api/admin/reservations",
      "/api/rooms/employee/search",
      "/api/admin/events",
      "/api/admin/feedback",
      "/api/auth/users",
    ]) {
      delayedPaths.set(p, 40);
    }

    const res = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();

    // Sequential 5 x 40ms would be >= 200ms; parallel must finish well under 140ms.
    expect(json.timingsMs.fanout).toBeGreaterThanOrEqual(35);
    expect(json.timingsMs.fanout).toBeLessThan(140);

    const serverTiming = res.headers.get("server-timing") ?? "";
    expect(serverTiming).toContain("session;dur=");
    expect(serverTiming).toContain("identity;dur=");
    expect(serverTiming).toContain("fanout;dur=");
    expect(serverTiming).toContain("validate;dur=");
    expect(serverTiming).toContain("total;dur=");
  });

  it("rejects invalid scope values with 400 INVALID_SCOPE", async () => {
    const cookie = await seedSession();
    const res = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=evil", { cookie }),
    );
    expect(res.status).toBe(400);
  });

  it("propagates one correlated auto-generated X-Request-Id across /api/auth/me and every fan-out call", async () => {
    const cookie = await seedSession();
    const res = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect(res.status).toBe(200);
    const responseReqId = res.headers.get("x-request-id");
    expect(responseReqId).toBeTruthy();
    expect(backendCalls.length).toBeGreaterThanOrEqual(6);
    for (const call of backendCalls) {
      expect(call.headers["x-request-id"]).toBe(responseReqId);
    }
  });

  it("enforces scope-level 403 FORBIDDEN_ROLE for analytics and audit scopes", async () => {
    const cookie = await seedSession();

    currentRole = "EVENT_COORDINATOR";
    const evAnalytics = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=analytics", { cookie }),
    );
    expect(evAnalytics.status).toBe(403);

    currentRole = "PROPERTY_MANAGER";
    const pmAudit = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=audit", { cookie }),
    );
    expect(pmAudit.status).toBe(403);

    currentRole = "REVENUE_MANAGER";
    const revAudit = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=audit", { cookie }),
    );
    expect(revAudit.status).toBe(403);
  });

  it("fails closed with no-store when /api/auth/me returns 401 and refresh cannot recover", async () => {
    const cookie = await seedSession();
    authMeStatus = 401;

    const res = await adminDashboardGet(
      makeRequest("/api/bff/dashboard/admin?scope=command", { cookie }),
    );
    expect([401, 503]).toContain(res.status);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});
