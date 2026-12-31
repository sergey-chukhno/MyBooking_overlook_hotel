import "server-only";

export type AllowedHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ProxyRouteRule {
  readonly prefix: string;
  readonly methods: readonly AllowedHttpMethod[];
}

/**
 * Explicit 24-prefix route and per-prefix HTTP-method allowlist covering all 22
 * backend Spring Boot controllers (IDP-T11 / OWASP API7:2023 / T-11 / P4-W4-T03 / P4-W4-T04).
 *
 * Sorted longest-prefix-first at lookup time so more specific prefixes such as
 * `/api/employee/reservations` (GET-only) are never shadowed by `/api/employee`.
 */
export const BFF_PROXY_ALLOWLIST: readonly ProxyRouteRule[] = Object.freeze([
  // 4 selective /api/auth/* prefixes (retired /login, /register, /reset-password, /logout denied)
  { prefix: "/api/auth/me", methods: ["GET"] },
  { prefix: "/api/auth/profile", methods: ["GET", "PUT"] },
  { prefix: "/api/auth/notification-preferences", methods: ["GET", "PUT"] },
  { prefix: "/api/auth/users", methods: ["GET", "POST", "PUT", "DELETE"] },

  // 20 domain controller prefixes
  { prefix: "/api/properties", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/rooms", methods: ["GET", "POST", "PUT", "PATCH", "DELETE"] },
  { prefix: "/api/room-attributes", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/virtual-suites", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/installations", methods: ["GET"] },
  { prefix: "/api/client/reservations", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/employee/reservations", methods: ["GET"] },
  { prefix: "/api/admin/reservations", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/feedback", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/feedback-replies", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/admin/feedback", methods: ["GET", "PUT", "DELETE"] },
  { prefix: "/api/events", methods: ["GET"] },
  { prefix: "/api/admin/events", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/event-bookings", methods: ["GET", "POST", "PUT"] },
  { prefix: "/api/loyalty", methods: ["GET", "POST"] },
  { prefix: "/api/admin/loyalty", methods: ["GET", "POST", "DELETE"] },
  { prefix: "/api/announcements", methods: ["GET", "POST", "PUT", "PATCH"] },
  { prefix: "/api/employee", methods: ["GET", "POST", "PUT"] },
  { prefix: "/api/admin/employees", methods: ["GET", "POST", "PUT", "DELETE"] },
  { prefix: "/api/admin/analytics", methods: ["GET"] },
]);

const SORTED_ALLOWLIST: readonly ProxyRouteRule[] = [...BFF_PROXY_ALLOWLIST].sort(
  (a, b) => b.prefix.length - a.prefix.length,
);

export type ProxyRouteValidationResult =
  | { ok: true; upstreamUrl: URL; upstreamPath: string; matchedPrefix: string }
  | { ok: false; status: 400 | 404 | 405; code: string; allowHeader?: string };

const FORBIDDEN_RAW_PATTERNS = [
  /[\x00-\x1f\x7f]/, // ASCII control chars & NUL
  /\\/, // raw backslash
  /%5c/i, // encoded backslash
  /%2f/i, // encoded slash
  /%2e/i, // encoded dot
  /%00/i, // encoded NUL
  /@/, // userinfo / authority confusion
  /\/\//, // double slash / protocol-relative confusion
  /(?:^|\/)\.\.(?:\/|$)/, // dot-dot traversal
  /(?:^|\/)\.(?:\/|$)/, // single-dot segment
];

function containsForbiddenPathSyntax(value: string): boolean {
  return FORBIDDEN_RAW_PATTERNS.some((pattern) => pattern.test(value));
}

function normalizeBffSubpath(rawPathname: string): string | null {
  if (!rawPathname.startsWith("/api/bff/")) {
    return null;
  }
  const subPath = rawPathname.slice("/api/bff".length); // starts with "/"
  if (!subPath || subPath === "/") {
    return null;
  }

  // Validate raw (undecoded) subpath first to catch %2f, %5c, %2e, //, @, NUL, etc.
  if (containsForbiddenPathSyntax(subPath)) {
    return null;
  }

  // Single-pass decode and re-validate decoded path
  let decoded: string;
  try {
    decoded = decodeURIComponent(subPath);
  } catch {
    return null;
  }

  if (containsForbiddenPathSyntax(decoded)) {
    return null;
  }

  // Remove trailing slash (except root) for consistent prefix matching
  const normalized = decoded.length > 1 && decoded.endsWith("/") ? decoded.slice(0, -1) : decoded;
  return `/api${normalized}`;
}

function findMatchingRule(upstreamPath: string): ProxyRouteRule | undefined {
  return SORTED_ALLOWLIST.find(
    (rule) => upstreamPath === rule.prefix || upstreamPath.startsWith(`${rule.prefix}/`),
  );
}

/**
 * Validates and resolves a browser `/api/bff/<path>` request against the fixed
 * trusted `backendInternalBaseUrl` and the 24-prefix + HTTP-method allowlist.
 */
export function resolveAllowedUpstreamUrl(params: {
  rawUrl: string;
  method: string;
  backendInternalBaseUrl: URL;
}): ProxyRouteValidationResult {
  let parsedIncoming: URL;
  try {
    parsedIncoming = new URL(params.rawUrl);
  } catch {
    return { ok: false, status: 400, code: "INVALID_PROXY_PATH" };
  }

  const upstreamPath = normalizeBffSubpath(parsedIncoming.pathname);
  if (!upstreamPath) {
    return { ok: false, status: 400, code: "INVALID_PROXY_PATH" };
  }

  const rule = findMatchingRule(upstreamPath);
  if (!rule) {
    return { ok: false, status: 404, code: "PROXY_ROUTE_NOT_ALLOWED" };
  }

  const normalizedMethod = params.method.toUpperCase() as AllowedHttpMethod;
  if (!rule.methods.includes(normalizedMethod)) {
    return {
      ok: false,
      status: 405,
      code: "METHOD_NOT_ALLOWED",
      allowHeader: rule.methods.join(", "),
    };
  }

  // Construct strictly against fixed trusted origin; never trust client host/scheme
  const upstreamUrl = new URL(upstreamPath, params.backendInternalBaseUrl.origin);
  upstreamUrl.search = parsedIncoming.search;

  if (upstreamUrl.origin !== params.backendInternalBaseUrl.origin) {
    return { ok: false, status: 400, code: "UPSTREAM_ORIGIN_VIOLATION" };
  }

  return {
    ok: true,
    upstreamUrl,
    upstreamPath,
    matchedPrefix: rule.prefix,
  };
}
