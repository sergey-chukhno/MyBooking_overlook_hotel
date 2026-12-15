import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { getBffConfig } from "@/lib/bff/config";
import { isMutatingHttpMethod, verifyProxyCsrf } from "@/lib/bff/csrf";
import { applyNoStoreHeaders, clearSessionCookie } from "@/lib/bff/oidc";
import { resolveAllowedUpstreamUrl } from "@/lib/bff/proxy-allowlist";
import {
  ProxyPayloadTooLargeError,
  buildClientResponseHeaders,
  buildUpstreamRequestHeaders,
  readBoundedRequestBody,
  sanitizeRequestId,
} from "@/lib/bff/proxy-headers";
import { logBffEvent } from "@/lib/bff/logger";
import { BffRedisUnavailableError, getRedisClient } from "@/lib/bff/redis";
import { ensureFreshSession } from "@/lib/bff/refresh-mutex";
import { getSession, type LoadedSession } from "@/lib/bff/session-store";

export const PROXY_UPSTREAM_RESPONSE_TIMEOUT_MS = 10_000;

export interface ProxyHandlerOptions {
  requireAuth?: boolean;
  fetchImpl?: typeof fetch;
  upstreamTimeoutMs?: number;
}

function jsonError(
  status: number,
  code: string,
  extraHeaders?: Record<string, string>,
): NextResponse {
  const res = NextResponse.json({ code }, { status, headers: extraHeaders });
  return applyNoStoreHeaders(res);
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === "TimeoutError" || err.name === "AbortError";
}

async function forwardOnce(params: {
  upstreamUrl: URL;
  method: string;
  incomingHeaders: Headers;
  accessToken?: string;
  body?: Uint8Array;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<{ response: Response; requestId: string }> {
  const { headers, requestId } = buildUpstreamRequestHeaders({
    incomingHeaders: params.incomingHeaders,
    accessToken: params.accessToken,
  });

  const bodyInit: BodyInit | undefined = params.body ? Buffer.from(params.body) : undefined;

  const response = await params.fetchImpl(params.upstreamUrl.toString(), {
    method: params.method,
    headers,
    body: bodyInit,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  return { response, requestId };
}

export async function handleBffProxyRequest(
  request: NextRequest,
  options: ProxyHandlerOptions = {},
): Promise<NextResponse> {
  const config = getBffConfig();
  const redis = getRedisClient(config);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.upstreamTimeoutMs ?? PROXY_UPSTREAM_RESPONSE_TIMEOUT_MS;
  const method = request.method.toUpperCase();
  const startedAt = Date.now();
  const initialRequestId = sanitizeRequestId(request.headers.get("x-request-id"));

  // 1. Anti-SSRF path normalization + 21-prefix + HTTP-method allowlist
  const routeCheck = resolveAllowedUpstreamUrl({
    rawUrl: request.url,
    method,
    backendInternalBaseUrl: config.backendInternalBaseUrl,
  });
  if (!routeCheck.ok) {
    const extra = routeCheck.allowHeader ? { Allow: routeCheck.allowHeader } : undefined;
    return jsonError(routeCheck.status, routeCheck.code, extra);
  }

  // 2. Enforce 64 KB body cap before touching Redis or upstream
  let bodyBytes: Uint8Array | undefined;
  try {
    bodyBytes = await readBoundedRequestBody(request);
  } catch (err) {
    if (err instanceof ProxyPayloadTooLargeError) {
      return jsonError(413, "PAYLOAD_TOO_LARGE");
    }
    return jsonError(400, "INVALID_REQUEST_BODY");
  }

  // 3. Session resolution (fail closed 401 on expired/missing cookie; 503 on Redis outage)
  const sid = request.cookies.get(config.sessionCookieName)?.value?.trim() ?? "";
  const mustBeAuthenticated = options.requireAuth === true || isMutatingHttpMethod(method);

  let session: LoadedSession | null = null;
  if (sid) {
    try {
      session = await getSession(sid, config, redis, { touch: true });
    } catch (err) {
      if (err instanceof BffRedisUnavailableError) {
        return jsonError(503, "SESSION_STORE_UNAVAILABLE", { "Retry-After": "5" });
      }
      throw err;
    }

    if (!session) {
      const res = jsonError(401, "SESSION_EXPIRED");
      clearSessionCookie(res, config);
      return res;
    }
  } else if (mustBeAuthenticated) {
    return jsonError(401, "UNAUTHENTICATED");
  }

  // 4. CSRF defense on all mutating methods (Origin/Referer + constant-time X-CSRF-Token)
  if (session) {
    const csrfCheck = verifyProxyCsrf({
      request,
      appPublicOrigin: config.appPublicOrigin,
      csrfSecret: session.payload.csrfSecret,
      sid: session.sid,
    });
    if (!csrfCheck.ok) {
      logBffEvent("warn", "bff_proxy_rejected", {
        requestId: initialRequestId,
        method,
        path: routeCheck.upstreamUrl.pathname,
        status: csrfCheck.status,
        code: csrfCheck.code,
        durationMs: Date.now() - startedAt,
      });
      return jsonError(csrfCheck.status, csrfCheck.code);
    }

    // 5. Proactive refresh via 10s distributed mutex when access_token expires in <= 30s
    try {
      const refreshOutcome = await ensureFreshSession(session, config, redis, { fetchImpl });
      if (refreshOutcome.status === "expired") {
        const res = jsonError(401, "SESSION_EXPIRED");
        clearSessionCookie(res, config);
        return res;
      }
      if (refreshOutcome.status === "unavailable") {
        return jsonError(503, "REFRESH_UNAVAILABLE", { "Retry-After": "5" });
      }
      session = refreshOutcome.session;
    } catch (err) {
      if (err instanceof BffRedisUnavailableError) {
        return jsonError(503, "SESSION_STORE_UNAVAILABLE", { "Retry-After": "5" });
      }
      throw err;
    }
  }

  // 6. Forward to fixed trusted BACKEND_INTERNAL_BASE_URL
  let upstreamResult: { response: Response; requestId: string };
  try {
    upstreamResult = await forwardOnce({
      upstreamUrl: routeCheck.upstreamUrl,
      method,
      incomingHeaders: request.headers,
      accessToken: session?.payload.accessToken,
      body: bodyBytes,
      fetchImpl,
      timeoutMs,
    });
  } catch (err) {
    const status = isTimeoutError(err) ? 504 : 502;
    const code = isTimeoutError(err) ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE";
    logBffEvent("error", "bff_proxy_upstream_error", {
      requestId: initialRequestId,
      method,
      path: routeCheck.upstreamUrl.pathname,
      status,
      code,
      durationMs: Date.now() - startedAt,
    });
    return jsonError(status, code);
  }

  // 7. Single downstream 401 retry after forced mutex refresh for authenticated sessions
  if (upstreamResult.response.status === 401 && session) {
    try {
      const retryRefresh = await ensureFreshSession(session, config, redis, {
        forceRefresh: true,
        fetchImpl,
      });
      if (retryRefresh.status === "expired") {
        const res = jsonError(401, "SESSION_EXPIRED");
        clearSessionCookie(res, config);
        return res;
      }
      if (retryRefresh.status === "ok") {
        session = retryRefresh.session;
        upstreamResult = await forwardOnce({
          upstreamUrl: routeCheck.upstreamUrl,
          method,
          incomingHeaders: request.headers,
          accessToken: session.payload.accessToken,
          body: bodyBytes,
          fetchImpl,
          timeoutMs,
        });
      }
    } catch (err) {
      if (err instanceof BffRedisUnavailableError) {
        return jsonError(503, "SESSION_STORE_UNAVAILABLE", { "Retry-After": "5" });
      }
      if (isTimeoutError(err)) {
        return jsonError(504, "UPSTREAM_TIMEOUT");
      }
      return jsonError(502, "UPSTREAM_UNAVAILABLE");
    }
  }

  const clientHeaders = buildClientResponseHeaders(
    upstreamResult.response.headers,
    upstreamResult.requestId,
  );

  // Preserve 204/304 empty-body responses cleanly
  const status = upstreamResult.response.status;
  logBffEvent(status >= 500 ? "error" : "info", "bff_proxy_completed", {
    requestId: upstreamResult.requestId,
    method,
    path: routeCheck.upstreamUrl.pathname,
    status,
    durationMs: Date.now() - startedAt,
  });
  if (status === 204 || status === 304) {
    return new NextResponse(null, { status, headers: clientHeaders });
  }

  const responseBuffer = await upstreamResult.response.arrayBuffer();
  return new NextResponse(responseBuffer, { status, headers: clientHeaders });
}
