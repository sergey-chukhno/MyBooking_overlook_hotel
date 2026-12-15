import "server-only";

import crypto from "node:crypto";

export const MAX_PROXY_BODY_BYTES = 64 * 1024; // 64 KB cap (T-11)
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const PROPERTY_ID_PATTERN =
  /^(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[1-9][0-9]{0,18})$/;

export class ProxyPayloadTooLargeError extends Error {
  constructor(maxBytes = MAX_PROXY_BODY_BYTES) {
    super(`Request body exceeds maximum allowed size of ${maxBytes} bytes`);
    this.name = "ProxyPayloadTooLargeError";
  }
}

export function sanitizeRequestId(candidate: string | null | undefined): string {
  if (candidate && REQUEST_ID_PATTERN.test(candidate.trim())) {
    return candidate.trim();
  }
  return crypto.randomUUID();
}

export function sanitizePropertyId(candidate: string | null | undefined): string | null {
  if (!candidate) {
    return null;
  }
  const trimmed = candidate.trim();
  if (PROPERTY_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Builds strictly allowlisted upstream request headers:
 *  - Strips all untrusted browser Cookie, Authorization, X-CSRF-Token, Host,
 *    X-Forwarded-*, X-Real-IP, Forwarded, and hop-by-hop headers.
 *  - Attaches server-side `Authorization: Bearer <accessToken>`, validated `X-Request-Id`,
 *    and optionally validated `X-Property-Id` (UUID or positive integer; Spring Boot
 *    HotelSecurityEvaluator remains the sole tenant authorization authority).
 */
export function buildUpstreamRequestHeaders(params: {
  incomingHeaders: Headers;
  accessToken?: string;
}): { headers: Headers; requestId: string } {
  const headers = new Headers();
  const requestId = sanitizeRequestId(params.incomingHeaders.get("x-request-id"));
  const propertyId = sanitizePropertyId(params.incomingHeaders.get("x-property-id"));

  const accept = params.incomingHeaders.get("accept");
  if (accept) {
    headers.set("accept", accept);
  } else {
    headers.set("accept", "application/json");
  }

  const contentType = params.incomingHeaders.get("content-type");
  if (contentType) {
    headers.set("content-type", contentType);
  }

  const acceptLanguage = params.incomingHeaders.get("accept-language");
  if (acceptLanguage) {
    headers.set("accept-language", acceptLanguage);
  }

  if (params.accessToken) {
    headers.set("authorization", `Bearer ${params.accessToken}`);
  }
  if (propertyId) {
    headers.set("x-property-id", propertyId);
  }
  headers.set("x-request-id", requestId);

  return { headers, requestId };
}

/**
 * Sanitizes upstream response headers before returning to the browser:
 *  - Strips any upstream Set-Cookie or hop-by-hop headers.
 *  - Enforces strict no-store cache directives.
 */
export function buildClientResponseHeaders(
  upstreamHeaders: Headers,
  requestId: string,
): Headers {
  const headers = new Headers();

  const contentType = upstreamHeaders.get("content-type");
  if (contentType) {
    headers.set("content-type", contentType);
  }

  const contentDisposition = upstreamHeaders.get("content-disposition");
  if (contentDisposition) {
    headers.set("content-disposition", contentDisposition);
  }

  headers.set("x-request-id", requestId);
  headers.set("cache-control", "no-store, no-cache, must-revalidate");
  headers.set("pragma", "no-cache");

  return headers;
}

/**
 * Reads a request body while enforcing the 64 KB cap on both Content-Length
 * and actual streamed bytes (defending against chunked-encoding bypasses).
 */
export async function readBoundedRequestBody(
  request: Request,
  maxBytes = MAX_PROXY_BODY_BYTES,
): Promise<Uint8Array | undefined> {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") {
    return undefined;
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new ProxyPayloadTooLargeError(maxBytes);
    }
  }

  if (!request.body) {
    return undefined;
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ProxyPayloadTooLargeError(maxBytes);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    return undefined;
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}
