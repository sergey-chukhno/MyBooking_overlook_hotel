import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { getBffConfig } from "@/lib/bff/config";
import {
  AdminDashboardScopeSchema,
  AnnouncementItemSchema,
  EmployeeLeaveItemSchema,
  EmployeeShiftItemSchema,
  EmployeeTaskItemSchema,
  EventItemSchema,
  FeedbackItemSchema,
  LoyaltyAccountItemSchema,
  LoyaltyTransactionItemSchema,
  MeProfileSchema,
  PropertyItemSchema,
  ReservationItemSchema,
  RoomItemSchema,
  UserItemSchema,
  parseSliceList,
  type AdminDashboardPayload,
  type DashboardTimingsMs,
  type SectionStatus,
  type StaffDashboardPayload,
} from "@/lib/bff/dashboard-schemas";
import { logBffEvent } from "@/lib/bff/logger";
import { applyNoStoreHeaders, clearSessionCookie } from "@/lib/bff/oidc";
import {
  buildUpstreamRequestHeaders,
  sanitizePropertyId,
  sanitizeRequestId,
} from "@/lib/bff/proxy-headers";
import { BffRedisUnavailableError, getRedisClient } from "@/lib/bff/redis";
import { ensureFreshSession } from "@/lib/bff/refresh-mutex";
import { getSession, type LoadedSession } from "@/lib/bff/session-store";
import {
  canAccessAdminConsole,
  canAccessEmployeeBookings,
  canAccessEmployeeConsole,
  canViewAnalytics,
  canViewEvents,
  canViewFeedback,
  canViewLoyalty,
  canViewReservations,
  canViewRooms,
  canViewUsers,
  isGlobalScopeRole,
  normalizeRoleForDisplay,
  type CanonicalRole,
} from "@/lib/rbac";

export const DASHBOARD_UPSTREAM_TIMEOUT_MS = 10_000;
const UUID_PROPERTY_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DashboardComposerOptions {
  fetchImpl?: typeof fetch;
  upstreamTimeoutMs?: number;
}

interface AuthContext {
  session: LoadedSession;
  role: CanonicalRole;
  requestId: string;
  propertyId: string | null;
  sessionMs: number;
  identityMs: number;
}

interface SliceResult<T> {
  items: T[];
  status: SectionStatus;
  validateMs: number;
}

function roundMs(value: number): number {
  return Math.max(0, Math.round(value * 10) / 10);
}

function formatServerTimingHeader(timings: DashboardTimingsMs): string {
  return [
    `session;dur=${timings.session}`,
    `identity;dur=${timings.identity}`,
    `fanout;dur=${timings.fanout}`,
    `validate;dur=${timings.validate}`,
    `total;dur=${timings.total}`,
  ].join(", ");
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === "TimeoutError" || err.name === "AbortError";
}

function jsonError(
  status: number,
  code: string,
  requestId: string,
  extraHeaders?: Record<string, string>,
): NextResponse {
  const res = NextResponse.json(
    { code },
    {
      status,
      headers: {
        "x-request-id": requestId,
        ...extraHeaders,
      },
    },
  );
  return applyNoStoreHeaders(res);
}

function skippedSlice<T>(): SliceResult<T> {
  return {
    items: [],
    status: { status: "skipped", httpStatus: null, reason: null },
    validateMs: 0,
  };
}

async function fetchJsonWithHeaders(params: {
  baseUrl: string | URL;
  path: string;
  incomingHeaders: Headers;
  requestId: string;
  accessToken: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<Response> {
  const upstreamUrl = new URL(params.path, params.baseUrl);
  const { headers } = buildUpstreamRequestHeaders({
    incomingHeaders: params.incomingHeaders,
    accessToken: params.accessToken,
  });
  headers.set("x-request-id", params.requestId);
  return params.fetchImpl(upstreamUrl.toString(), {
    method: "GET",
    headers,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(params.timeoutMs),
  });
}

async function authenticateCompositionRequest(
  request: NextRequest,
  options: DashboardComposerOptions,
): Promise<{ ok: true; ctx: AuthContext } | { ok: false; response: NextResponse }> {
  const config = getBffConfig();
  const redis = getRedisClient(config);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.upstreamTimeoutMs ?? DASHBOARD_UPSTREAM_TIMEOUT_MS;
  const requestId = sanitizeRequestId(request.headers.get("x-request-id"));
  const propertyId = sanitizePropertyId(request.headers.get("x-property-id"));

  const sessionStart = performance.now();
  const sid = request.cookies.get(config.sessionCookieName)?.value?.trim() ?? "";
  if (!sid) {
    return { ok: false, response: jsonError(401, "UNAUTHENTICATED", requestId) };
  }

  let session: LoadedSession | null = null;
  try {
    session = await getSession(sid, config, redis, { touch: true });
  } catch (err) {
    if (err instanceof BffRedisUnavailableError) {
      return {
        ok: false,
        response: jsonError(503, "SESSION_STORE_UNAVAILABLE", requestId, { "Retry-After": "5" }),
      };
    }
    throw err;
  }

  if (!session) {
    const res = jsonError(401, "SESSION_EXPIRED", requestId);
    clearSessionCookie(res, config);
    return { ok: false, response: res };
  }

  try {
    const refreshOutcome = await ensureFreshSession(session, config, redis, { fetchImpl });
    if (refreshOutcome.status === "expired") {
      const res = jsonError(401, "SESSION_EXPIRED", requestId);
      clearSessionCookie(res, config);
      return { ok: false, response: res };
    }
    if (refreshOutcome.status === "unavailable") {
      return {
        ok: false,
        response: jsonError(503, "REFRESH_UNAVAILABLE", requestId, { "Retry-After": "5" }),
      };
    }
    session = refreshOutcome.session;
  } catch (err) {
    if (err instanceof BffRedisUnavailableError) {
      return {
        ok: false,
        response: jsonError(503, "SESSION_STORE_UNAVAILABLE", requestId, { "Retry-After": "5" }),
      };
    }
    throw err;
  }
  const sessionMs = roundMs(performance.now() - sessionStart);

  // Resolve authoritative caller role from Spring Boot /api/auth/me (never from browser input)
  const identityStart = performance.now();
  let meRes: Response;
  try {
    meRes = await fetchJsonWithHeaders({
      baseUrl: config.backendInternalBaseUrl,
      path: "/api/auth/me",
      incomingHeaders: request.headers,
      requestId,
      accessToken: session.payload.accessToken,
      fetchImpl,
      timeoutMs,
    });
  } catch (err) {
    const status = isTimeoutError(err) ? 504 : 502;
    const code = isTimeoutError(err) ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE";
    return { ok: false, response: jsonError(status, code, requestId) };
  }

  if (meRes.status === 401) {
    try {
      const retryRefresh = await ensureFreshSession(session, config, redis, {
        forceRefresh: true,
        fetchImpl,
      });
      if (retryRefresh.status === "expired") {
        const res = jsonError(401, "SESSION_EXPIRED", requestId);
        clearSessionCookie(res, config);
        return { ok: false, response: res };
      }
      if (retryRefresh.status === "unavailable") {
        return {
          ok: false,
          response: jsonError(503, "REFRESH_UNAVAILABLE", requestId, { "Retry-After": "5" }),
        };
      }
      session = retryRefresh.session;
      meRes = await fetchJsonWithHeaders({
        baseUrl: config.backendInternalBaseUrl,
        path: "/api/auth/me",
        incomingHeaders: request.headers,
        requestId,
        accessToken: session.payload.accessToken,
        fetchImpl,
        timeoutMs,
      });
    } catch (err) {
      if (err instanceof BffRedisUnavailableError) {
        return {
          ok: false,
          response: jsonError(503, "SESSION_STORE_UNAVAILABLE", requestId, { "Retry-After": "5" }),
        };
      }
      const status = isTimeoutError(err) ? 504 : 502;
      const code = isTimeoutError(err) ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE";
      return { ok: false, response: jsonError(status, code, requestId) };
    }
  }

  if (!meRes.ok) {
    if (meRes.status === 401) {
      const res = jsonError(401, "SESSION_EXPIRED", requestId);
      clearSessionCookie(res, config);
      return { ok: false, response: res };
    }
    return { ok: false, response: jsonError(meRes.status === 403 ? 403 : 502, "IDENTITY_LOOKUP_FAILED", requestId) };
  }

  let meJson: unknown;
  try {
    meJson = await meRes.json();
  } catch {
    return { ok: false, response: jsonError(502, "SCHEMA_VALIDATION_FAILED", requestId) };
  }

  const parsedMe = MeProfileSchema.safeParse(meJson);
  if (!parsedMe.success) {
    return { ok: false, response: jsonError(502, "SCHEMA_VALIDATION_FAILED", requestId) };
  }
  const identityMs = roundMs(performance.now() - identityStart);

  return {
    ok: true,
    ctx: {
      session,
      role: normalizeRoleForDisplay(parsedMe.data.role),
      requestId,
      propertyId,
      sessionMs,
      identityMs,
    },
  };
}

async function fetchValidatedSlice<T extends z.ZodTypeAny>(params: {
  enabled: boolean;
  path: string;
  schema: T;
  baseUrl: string | URL;
  incomingHeaders: Headers;
  requestId: string;
  accessToken: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<SliceResult<z.infer<T>>> {
  if (!params.enabled) {
    return skippedSlice<z.infer<T>>();
  }

  let response: Response;
  try {
    response = await fetchJsonWithHeaders({
      baseUrl: params.baseUrl,
      path: params.path,
      incomingHeaders: params.incomingHeaders,
      requestId: params.requestId,
      accessToken: params.accessToken,
      fetchImpl: params.fetchImpl,
      timeoutMs: params.timeoutMs,
    });
  } catch (err) {
    const timedOut = isTimeoutError(err);
    return {
      items: [],
      status: {
        status: "error",
        httpStatus: timedOut ? 504 : 502,
        reason: timedOut ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE",
      },
      validateMs: 0,
    };
  }

  if (!response.ok) {
    return {
      items: [],
      status: {
        status: "error",
        httpStatus: response.status,
        reason: `HTTP_${response.status}`,
      },
      validateMs: 0,
    };
  }

  let rawJson: unknown;
  const validateStart = performance.now();
  try {
    rawJson = await response.json();
  } catch {
    return {
      items: [],
      status: {
        status: "error",
        httpStatus: 502,
        reason: "SCHEMA_VALIDATION_FAILED",
      },
      validateMs: roundMs(performance.now() - validateStart),
    };
  }

  const parsed = parseSliceList(params.schema, rawJson);
  const validateMs = roundMs(performance.now() - validateStart);

  if (!parsed.ok) {
    return {
      items: [],
      status: {
        status: "error",
        httpStatus: 502,
        reason: parsed.reason,
      },
      validateMs,
    };
  }

  return {
    items: parsed.items,
    status: {
      status: "ok",
      httpStatus: response.status,
      reason: null,
    },
    validateMs,
  };
}

function summarizeSliceStatuses(statuses: SectionStatus[]): {
  attemptedSlices: number;
  failedSlices: number;
} {
  let attemptedSlices = 0;
  let failedSlices = 0;
  for (const s of statuses) {
    if (s.status !== "skipped") {
      attemptedSlices += 1;
      if (s.status === "error") {
        failedSlices += 1;
      }
    }
  }
  return { attemptedSlices, failedSlices };
}

function unwrapSettled<T>(
  outcome: PromiseSettledResult<SliceResult<T>>,
): SliceResult<T> {
  if (outcome.status === "fulfilled") {
    return outcome.value;
  }
  return {
    items: [],
    status: {
      status: "error",
      httpStatus: 502,
      reason: "UPSTREAM_UNAVAILABLE",
    },
    validateMs: 0,
  };
}

export async function composeAdminDashboard(
  request: NextRequest,
  options: DashboardComposerOptions = {},
): Promise<NextResponse> {
  const totalStart = performance.now();
  const config = getBffConfig();
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.upstreamTimeoutMs ?? DASHBOARD_UPSTREAM_TIMEOUT_MS;

  const rawScope = request.nextUrl.searchParams.get("scope") ?? "command";
  const scopeCheck = AdminDashboardScopeSchema.safeParse(rawScope);
  if (!scopeCheck.success) {
    return jsonError(
      400,
      "INVALID_SCOPE",
      sanitizeRequestId(request.headers.get("x-request-id")),
    );
  }
  const scope = scopeCheck.data;

  const auth = await authenticateCompositionRequest(request, options);
  if (!auth.ok) {
    return auth.response;
  }
  const { ctx } = auth;

  if (!canAccessAdminConsole(ctx.role)) {
    logBffEvent("warn", "bff_dashboard_rejected", {
      requestId: ctx.requestId,
      endpoint: "/api/bff/dashboard/admin",
      scope,
      role: ctx.role,
      status: 403,
      code: "FORBIDDEN_ROLE",
      durationMs: roundMs(performance.now() - totalStart),
    });
    return jsonError(403, "FORBIDDEN_ROLE", ctx.requestId);
  }

  if (scope === "audit" && !isGlobalScopeRole(ctx.role)) {
    logBffEvent("warn", "bff_dashboard_rejected", {
      requestId: ctx.requestId,
      endpoint: "/api/bff/dashboard/admin",
      scope,
      role: ctx.role,
      status: 403,
      code: "FORBIDDEN_ROLE",
      durationMs: roundMs(performance.now() - totalStart),
    });
    return jsonError(403, "FORBIDDEN_ROLE", ctx.requestId);
  }

  if (scope === "analytics" && !canViewAnalytics(ctx.role)) {
    logBffEvent("warn", "bff_dashboard_rejected", {
      requestId: ctx.requestId,
      endpoint: "/api/bff/dashboard/admin",
      scope,
      role: ctx.role,
      status: 403,
      code: "FORBIDDEN_ROLE",
      durationMs: roundMs(performance.now() - totalStart),
    });
    return jsonError(403, "FORBIDDEN_ROLE", ctx.requestId);
  }

  const baseParams = {
    baseUrl: config.backendInternalBaseUrl,
    incomingHeaders: request.headers,
    requestId: ctx.requestId,
    accessToken: ctx.session.payload.accessToken,
    fetchImpl,
    timeoutMs,
  };

  // Only forward explicit propertyPublicId for global-scope roles; non-global managers
  // are scoped strictly by Spring Boot's principal.getAssignedPropertyIds() so
  // AuthProvider's default activeList[0] never shows another hotel's rooms.
  const roomPropertyParam =
    isGlobalScopeRole(ctx.role) && ctx.propertyId && UUID_PROPERTY_RE.test(ctx.propertyId)
      ? `&propertyPublicId=${encodeURIComponent(ctx.propertyId)}`
      : "";

  const fanoutStart = performance.now();
  const [
    reservationsOut,
    roomsOut,
    eventsOut,
    feedbackOut,
    usersOut,
    loyaltyAccountsOut,
    loyaltyTransactionsOut,
    propertiesOut,
  ] = await Promise.allSettled([
    fetchValidatedSlice({
      ...baseParams,
      enabled: canViewReservations(ctx.role),
      path:
        scope === "analytics"
          ? "/api/admin/reservations?page=0&size=500"
          : "/api/admin/reservations?page=0&size=250",
      schema: ReservationItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: (scope === "command" || scope === "analytics") && canViewRooms(ctx.role),
      path:
        scope === "analytics"
          ? `/api/rooms/employee/search?page=0&size=500${roomPropertyParam}`
          : `/api/rooms/employee/search?page=0&size=250${roomPropertyParam}`,
      schema: RoomItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: (scope === "command" || scope === "analytics") && canViewEvents(ctx.role),
      path: "/api/admin/events?page=0&size=250",
      schema: EventItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: (scope === "command" || scope === "analytics") && canViewFeedback(ctx.role),
      path: "/api/admin/feedback?page=0&size=250",
      schema: FeedbackItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: (scope === "command" || scope === "audit") && canViewUsers(ctx.role),
      path: "/api/auth/users",
      schema: UserItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: (scope === "analytics" || scope === "audit") && canViewLoyalty(ctx.role),
      path: "/api/admin/loyalty/accounts?page=0&size=250",
      schema: LoyaltyAccountItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: scope === "audit" && canViewLoyalty(ctx.role),
      path: "/api/admin/loyalty/transactions?page=0&size=250",
      schema: LoyaltyTransactionItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: true,
      path: "/api/properties",
      schema: PropertyItemSchema,
    }),
  ]);
  const fanoutMs = roundMs(performance.now() - fanoutStart);

  const reservations = unwrapSettled(reservationsOut);
  const rooms = unwrapSettled(roomsOut);
  const events = unwrapSettled(eventsOut);
  const feedback = unwrapSettled(feedbackOut);
  const users = unwrapSettled(usersOut);
  const loyaltyAccounts = unwrapSettled(loyaltyAccountsOut);
  const loyaltyTransactions = unwrapSettled(loyaltyTransactionsOut);
  const properties = unwrapSettled(propertiesOut);

  const validateMs = roundMs(
    reservations.validateMs +
      rooms.validateMs +
      events.validateMs +
      feedback.validateMs +
      users.validateMs +
      loyaltyAccounts.validateMs +
      loyaltyTransactions.validateMs +
      properties.validateMs,
  );
  const totalMs = roundMs(performance.now() - totalStart);

  const timingsMs: DashboardTimingsMs = {
    session: ctx.sessionMs,
    identity: ctx.identityMs,
    fanout: fanoutMs,
    validate: validateMs,
    total: totalMs,
  };

  const payload: AdminDashboardPayload = {
    scope,
    role: ctx.role,
    propertyId: ctx.propertyId,
    generatedAt: new Date().toISOString(),
    timingsMs,
    sections: {
      reservations: reservations.status,
      rooms: rooms.status,
      events: events.status,
      feedback: feedback.status,
      users: users.status,
      loyaltyAccounts: loyaltyAccounts.status,
      loyaltyTransactions: loyaltyTransactions.status,
      properties: properties.status,
    },
    data: {
      reservations: reservations.items,
      rooms: rooms.items,
      events: events.items,
      feedback: feedback.items,
      users: users.items,
      loyaltyAccounts: loyaltyAccounts.items,
      loyaltyTransactions: loyaltyTransactions.items,
      properties: properties.items,
    },
  };

  const { attemptedSlices, failedSlices } = summarizeSliceStatuses(
    Object.values(payload.sections),
  );
  logBffEvent(failedSlices > 0 ? "warn" : "info", "bff_dashboard_composed", {
    requestId: ctx.requestId,
    endpoint: "/api/bff/dashboard/admin",
    scope,
    role: ctx.role,
    propertyId: ctx.propertyId,
    attemptedSlices,
    failedSlices,
    durationMs: totalMs,
  });

  const res = NextResponse.json(payload, {
    status: 200,
    headers: {
      "x-request-id": ctx.requestId,
      "server-timing": formatServerTimingHeader(timingsMs),
    },
  });
  return applyNoStoreHeaders(res);
}

export async function composeStaffDashboard(
  request: NextRequest,
  options: DashboardComposerOptions = {},
): Promise<NextResponse> {
  const totalStart = performance.now();
  const config = getBffConfig();
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.upstreamTimeoutMs ?? DASHBOARD_UPSTREAM_TIMEOUT_MS;

  const auth = await authenticateCompositionRequest(request, options);
  if (!auth.ok) {
    return auth.response;
  }
  const { ctx } = auth;

  if (!canAccessEmployeeConsole(ctx.role)) {
    logBffEvent("warn", "bff_dashboard_rejected", {
      requestId: ctx.requestId,
      endpoint: "/api/bff/dashboard/staff",
      role: ctx.role,
      status: 403,
      code: "FORBIDDEN_ROLE",
      durationMs: roundMs(performance.now() - totalStart),
    });
    return jsonError(403, "FORBIDDEN_ROLE", ctx.requestId);
  }

  const baseParams = {
    baseUrl: config.backendInternalBaseUrl,
    incomingHeaders: request.headers,
    requestId: ctx.requestId,
    accessToken: ctx.session.payload.accessToken,
    fetchImpl,
    timeoutMs,
  };

  // Only forward explicit propertyPublicId for global-scope roles; non-global staff
  // are scoped strictly by Spring Boot's principal.getAssignedPropertyIds() so
  // AuthProvider's default activeList[0] never triggers 403 for Property 2+ staff.
  const roomPropertyParam =
    isGlobalScopeRole(ctx.role) && ctx.propertyId && UUID_PROPERTY_RE.test(ctx.propertyId)
      ? `&propertyPublicId=${encodeURIComponent(ctx.propertyId)}`
      : "";

  const fanoutStart = performance.now();
  const [
    roomsOut,
    reservationsOut,
    tasksOut,
    shiftsOut,
    leaveRequestsOut,
    announcementsOut,
    propertiesOut,
  ] = await Promise.allSettled([
    fetchValidatedSlice({
      ...baseParams,
      enabled: true,
      path: `/api/rooms/employee/search?page=0&size=250${roomPropertyParam}`,
      schema: RoomItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: canAccessEmployeeBookings(ctx.role),
      path: "/api/employee/reservations/search?page=0&size=250",
      schema: ReservationItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: true,
      path: "/api/employee/tasks?page=0&size=100",
      schema: EmployeeTaskItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: true,
      path: "/api/employee/shifts?page=0&size=100",
      schema: EmployeeShiftItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: true,
      path: "/api/employee/leave-requests?page=0&size=100",
      schema: EmployeeLeaveItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: true,
      path: "/api/announcements?page=0&size=4",
      schema: AnnouncementItemSchema,
    }),
    fetchValidatedSlice({
      ...baseParams,
      enabled: true,
      path: "/api/properties",
      schema: PropertyItemSchema,
    }),
  ]);
  const fanoutMs = roundMs(performance.now() - fanoutStart);

  const rooms = unwrapSettled(roomsOut);
  const reservations = unwrapSettled(reservationsOut);
  const tasks = unwrapSettled(tasksOut);
  const shifts = unwrapSettled(shiftsOut);
  const leaveRequests = unwrapSettled(leaveRequestsOut);
  const announcements = unwrapSettled(announcementsOut);
  const properties = unwrapSettled(propertiesOut);

  const validateMs = roundMs(
    rooms.validateMs +
      reservations.validateMs +
      tasks.validateMs +
      shifts.validateMs +
      leaveRequests.validateMs +
      announcements.validateMs +
      properties.validateMs,
  );
  const totalMs = roundMs(performance.now() - totalStart);

  const timingsMs: DashboardTimingsMs = {
    session: ctx.sessionMs,
    identity: ctx.identityMs,
    fanout: fanoutMs,
    validate: validateMs,
    total: totalMs,
  };

  const payload: StaffDashboardPayload = {
    role: ctx.role,
    propertyId: ctx.propertyId,
    generatedAt: new Date().toISOString(),
    timingsMs,
    sections: {
      rooms: rooms.status,
      reservations: reservations.status,
      tasks: tasks.status,
      shifts: shifts.status,
      leaveRequests: leaveRequests.status,
      announcements: announcements.status,
      properties: properties.status,
    },
    data: {
      rooms: rooms.items,
      reservations: reservations.items,
      tasks: tasks.items,
      shifts: shifts.items,
      leaveRequests: leaveRequests.items,
      announcements: announcements.items,
      properties: properties.items,
    },
  };

  const { attemptedSlices, failedSlices } = summarizeSliceStatuses(
    Object.values(payload.sections),
  );
  logBffEvent(failedSlices > 0 ? "warn" : "info", "bff_dashboard_composed", {
    requestId: ctx.requestId,
    endpoint: "/api/bff/dashboard/staff",
    role: ctx.role,
    propertyId: ctx.propertyId,
    attemptedSlices,
    failedSlices,
    durationMs: totalMs,
  });

  const res = NextResponse.json(payload, {
    status: 200,
    headers: {
      "x-request-id": ctx.requestId,
      "server-timing": formatServerTimingHeader(timingsMs),
    },
  });
  return applyNoStoreHeaders(res);
}
