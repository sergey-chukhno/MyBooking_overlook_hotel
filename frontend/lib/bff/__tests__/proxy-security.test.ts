import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { deriveCsrfToken, generateCsrfSecret, generateSessionId } from "@/lib/bff/crypto";
import { isMutatingHttpMethod, verifyProxyCsrf } from "@/lib/bff/csrf";
import {
  BFF_PROXY_ALLOWLIST,
  resolveAllowedUpstreamUrl,
} from "@/lib/bff/proxy-allowlist";
import {
  MAX_PROXY_BODY_BYTES,
  ProxyPayloadTooLargeError,
  buildClientResponseHeaders,
  buildUpstreamRequestHeaders,
  readBoundedRequestBody,
  sanitizePropertyId,
  sanitizeRequestId,
} from "@/lib/bff/proxy-headers";

const APP_ORIGIN = "https://app.mybooking.example";
const BACKEND_ORIGIN = new URL("http://backend:8080");

describe("proxy-allowlist (anti-SSRF & 24-prefix contract)", () => {
  it("contains exactly 24 allowlisted prefixes across all 20 backend controllers", () => {
    expect(BFF_PROXY_ALLOWLIST).toHaveLength(24);
  });

  it("allows P4-W4-T03 /api/room-attributes and /api/virtual-suites routes and flags mutations as CSRF/auth protected", () => {
    const attrGet = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/room-attributes?includeInactive=false`,
      method: "GET",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(attrGet.ok).toBe(true);
    if (attrGet.ok) {
      expect(attrGet.matchedPrefix).toBe("/api/room-attributes");
      expect(attrGet.upstreamUrl.pathname).toBe("/api/room-attributes");
    }

    const vsGet = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/virtual-suites/01950000-0000-7000-8000-000000000099?checkIn=2027-01-10&checkOut=2027-01-12`,
      method: "GET",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(vsGet.ok).toBe(true);
    if (vsGet.ok) {
      expect(vsGet.matchedPrefix).toBe("/api/virtual-suites");
    }

    const attrPatch = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/room-attributes/01950000-0000-7000-8000-000000000099`,
      method: "PATCH",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(attrPatch.ok).toBe(false);
    if (!attrPatch.ok) {
      expect(attrPatch.status).toBe(405);
    }

    expect(isMutatingHttpMethod("GET")).toBe(false);
    expect(isMutatingHttpMethod("POST")).toBe(true);
    expect(isMutatingHttpMethod("PUT")).toBe(true);
    expect(isMutatingHttpMethod("PATCH")).toBe(true);
    expect(isMutatingHttpMethod("DELETE")).toBe(true);
  });

  it("allows P4-W4-T04 PATCH /api/rooms/{id}/photos/reorder under /api/rooms prefix", () => {
    const reorderPatch = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/rooms/01950000-0000-7000-8000-000000000042/photos/reorder`,
      method: "PATCH",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(reorderPatch.ok).toBe(true);
    if (reorderPatch.ok) {
      expect(reorderPatch.matchedPrefix).toBe("/api/rooms");
      expect(reorderPatch.upstreamUrl.pathname).toBe(
        "/api/rooms/01950000-0000-7000-8000-000000000042/photos/reorder",
      );
    }

    const photosGet = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/rooms/01950000-0000-7000-8000-000000000042/photos?includeInactive=true`,
      method: "GET",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(photosGet.ok).toBe(true);
    if (photosGet.ok) {
      expect(photosGet.matchedPrefix).toBe("/api/rooms");
    }
  });

  it("allows valid allowlisted paths and preserves query parameters against fixed backend origin", () => {
    const res = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/client/reservations/01950000-0000-7000-8000-000000000001?page=0&size=10`,
      method: "GET",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.upstreamUrl.toString()).toBe(
        "http://backend:8080/api/client/reservations/01950000-0000-7000-8000-000000000001?page=0&size=10",
      );
      expect(res.matchedPrefix).toBe("/api/client/reservations");
    }
  });

  it("enforces longest-prefix precedence so /api/employee/reservations stays GET-only", () => {
    const getRes = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/employee/reservations`,
      method: "GET",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(getRes.ok).toBe(true);

    const postRes = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/employee/reservations`,
      method: "POST",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(postRes).toEqual({
      ok: false,
      status: 405,
      code: "METHOD_NOT_ALLOWED",
      allowHeader: "GET",
    });
  });

  it("rejects disallowed HTTP methods on allowlisted prefixes with 405", () => {
    const deleteAnalytics = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/admin/analytics/dashboard`,
      method: "DELETE",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(deleteAnalytics.ok).toBe(false);
    if (!deleteAnalytics.ok) {
      expect(deleteAnalytics.status).toBe(405);
      expect(deleteAnalytics.allowHeader).toBe("GET");
    }

    const postEvents = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}/api/bff/events`,
      method: "POST",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(postEvents.ok).toBe(false);
    if (!postEvents.ok) {
      expect(postEvents.status).toBe(405);
    }
  });

  it.each([
    "/api/bff/auth/login",
    "/api/bff/auth/register",
    "/api/bff/auth/change-password",
    "/api/bff/auth/reset-password",
    "/api/bff/auth/logout",
    "/api/bff/actuator/health",
    "/api/bff/actuator/env",
    "/api/bff/swagger-ui/index.html",
    "/api/bff/v3/api-docs",
    "/api/bff/rooms-evil/123",
  ])("blocks unallowlisted or retired route %s with 404", (path) => {
    const res = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}${path}`,
      method: "GET",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(404);
    }
  });

  it.each([
    ["encoded dot-dot slash", "/api/bff/..%2factuator/health"],
    ["raw traversal", "/api/bff/rooms/../../actuator/env"],
    ["at-sign host confusion", "/api/bff/@evil.tld/rooms"],
    ["double slash cloud metadata", "/api/bff//169.254.169.254/latest/meta-data"],
    ["encoded backslash", "/api/bff/rooms%5c..%5cactuator"],
    ["encoded slash", "/api/bff/rooms%2f123"],
    ["encoded null byte", "/api/bff/rooms%00.json"],
  ])("rejects SSRF / traversal probe (%s) with 400", (_label, path) => {
    const res = resolveAllowedUpstreamUrl({
      rawUrl: `${APP_ORIGIN}${path}`,
      method: "GET",
      backendInternalBaseUrl: BACKEND_ORIGIN,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
    }
  });
});

describe("proxy-headers & 64 KB body cap", () => {
  it("strips untrusted browser headers and attaches server-side Bearer token and validated X-Request-Id", () => {
    const incoming = new Headers({
      cookie: "__Host-bm_session=secret-sid",
      authorization: "Bearer attacker-forged-token",
      "x-csrf-token": "csrf-val",
      host: "evil.internal",
      "x-forwarded-host": "evil.internal",
      "x-forwarded-for": "1.2.3.4",
      "x-real-ip": "1.2.3.4",
      accept: "application/json",
      "content-type": "application/json",
      "accept-language": "en-US",
      "x-request-id": "req_valid_12345",
    });

    const { headers, requestId } = buildUpstreamRequestHeaders({
      incomingHeaders: incoming,
      accessToken: "server-session-access-token",
    });

    expect(requestId).toBe("req_valid_12345");
    expect(headers.get("authorization")).toBe("Bearer server-session-access-token");
    expect(headers.get("x-request-id")).toBe("req_valid_12345");
    expect(headers.get("accept")).toBe("application/json");
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("accept-language")).toBe("en-US");

    // Sensitive & spoofing headers must be stripped
    expect(headers.get("cookie")).toBeNull();
    expect(headers.get("x-csrf-token")).toBeNull();
    expect(headers.get("host")).toBeNull();
    expect(headers.get("x-forwarded-host")).toBeNull();
    expect(headers.get("x-forwarded-for")).toBeNull();
    expect(headers.get("x-real-ip")).toBeNull();
  });

  it("regenerates invalid X-Request-Id values", () => {
    expect(sanitizeRequestId("req_valid_12345")).toBe("req_valid_12345");
    expect(sanitizeRequestId("bad\r\nid")).not.toBe("bad\r\nid");
    expect(sanitizeRequestId("short")).not.toBe("short");
  });

  it("validates X-Property-Id as UUID or positive integer and strips invalid or CRLF values", () => {
    const validUuid = "01950000-0000-7000-8000-000000000001";
    expect(sanitizePropertyId(validUuid)).toBe(validUuid);
    expect(sanitizePropertyId(`  ${validUuid}  `)).toBe(validUuid);
    expect(sanitizePropertyId("1")).toBe("1");
    expect(sanitizePropertyId("42")).toBe("42");

    expect(sanitizePropertyId("0")).toBeNull();
    expect(sanitizePropertyId("-5")).toBeNull();
    expect(sanitizePropertyId("1\r\nX-Injected: evil")).toBeNull();
    expect(sanitizePropertyId("../../etc/passwd")).toBeNull();
    expect(sanitizePropertyId("not-a-uuid")).toBeNull();
    expect(sanitizePropertyId("")).toBeNull();
    expect(sanitizePropertyId(null)).toBeNull();

    const validIncoming = new Headers({ "x-property-id": validUuid });
    const { headers: validHeaders } = buildUpstreamRequestHeaders({
      incomingHeaders: validIncoming,
      accessToken: "tok",
    });
    expect(validHeaders.get("x-property-id")).toBe(validUuid);

    const invalidIncoming = new Headers({ "x-property-id": "bad; DROP TABLE room.property" });
    const { headers: strippedHeaders } = buildUpstreamRequestHeaders({
      incomingHeaders: invalidIncoming,
      accessToken: "tok",
    });
    expect(strippedHeaders.get("x-property-id")).toBeNull();
  });

  it("strips upstream Set-Cookie and forces Cache-Control: no-store on client responses", () => {
    const upstream = new Headers({
      "content-type": "application/json",
      "set-cookie": "JSESSIONID=should-never-reach-browser",
      "cache-control": "public, max-age=3600",
    });

    const clientHeaders = buildClientResponseHeaders(upstream, "req-12345678");
    expect(clientHeaders.get("set-cookie")).toBeNull();
    expect(clientHeaders.get("cache-control")).toBe("no-store, no-cache, must-revalidate");
    expect(clientHeaders.get("pragma")).toBe("no-cache");
    expect(clientHeaders.get("x-request-id")).toBe("req-12345678");
  });

  it("accepts bodies <= 64 KB and rejects bodies > 64 KB with ProxyPayloadTooLargeError", async () => {
    const okBody = "a".repeat(1024);
    const okReq = new Request(`${APP_ORIGIN}/api/bff/rooms`, {
      method: "POST",
      body: okBody,
    });
    const read = await readBoundedRequestBody(okReq);
    expect(read?.byteLength).toBe(1024);

    const oversizedBody = "x".repeat(MAX_PROXY_BODY_BYTES + 1);
    const oversizedReq = new Request(`${APP_ORIGIN}/api/bff/rooms`, {
      method: "POST",
      body: oversizedBody,
    });
    await expect(readBoundedRequestBody(oversizedReq)).rejects.toThrow(ProxyPayloadTooLargeError);
  });
});

describe("csrf guard", () => {
  const sid = generateSessionId();
  const csrfSecret = generateCsrfSecret();
  const validToken = deriveCsrfToken(csrfSecret, sid);

  it("allows safe GET requests without CSRF headers", () => {
    expect(isMutatingHttpMethod("GET")).toBe(false);
    const req = new NextRequest(`${APP_ORIGIN}/api/bff/rooms`, { method: "GET" });
    expect(verifyProxyCsrf({ request: req, appPublicOrigin: APP_ORIGIN, csrfSecret, sid })).toEqual({
      ok: true,
    });
  });

  it("accepts mutating requests with valid Origin and X-CSRF-Token", () => {
    const req = new NextRequest(`${APP_ORIGIN}/api/bff/client/reservations`, {
      method: "POST",
      headers: {
        origin: APP_ORIGIN,
        "x-csrf-token": validToken,
      },
    });
    expect(verifyProxyCsrf({ request: req, appPublicOrigin: APP_ORIGIN, csrfSecret, sid })).toEqual({
      ok: true,
    });
  });

  it("rejects mutating requests with forged Origin, missing X-CSRF-Token, or wrong-session token (403)", () => {
    const forgedOrigin = new NextRequest(`${APP_ORIGIN}/api/bff/client/reservations`, {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "x-csrf-token": validToken,
      },
    });
    expect(
      verifyProxyCsrf({ request: forgedOrigin, appPublicOrigin: APP_ORIGIN, csrfSecret, sid }),
    ).toEqual({ ok: false, status: 403, code: "CSRF_ORIGIN_MISMATCH" });

    const missingToken = new NextRequest(`${APP_ORIGIN}/api/bff/client/reservations`, {
      method: "DELETE",
      headers: { origin: APP_ORIGIN },
    });
    expect(
      verifyProxyCsrf({ request: missingToken, appPublicOrigin: APP_ORIGIN, csrfSecret, sid }),
    ).toEqual({ ok: false, status: 403, code: "CSRF_TOKEN_INVALID" });

    const wrongSessionToken = deriveCsrfToken(csrfSecret, generateSessionId());
    const wrongSessionReq = new NextRequest(`${APP_ORIGIN}/api/bff/client/reservations`, {
      method: "PUT",
      headers: {
        origin: APP_ORIGIN,
        "x-csrf-token": wrongSessionToken,
      },
    });
    expect(
      verifyProxyCsrf({ request: wrongSessionReq, appPublicOrigin: APP_ORIGIN, csrfSecret, sid }),
    ).toEqual({ ok: false, status: 403, code: "CSRF_TOKEN_INVALID" });
  });
});
