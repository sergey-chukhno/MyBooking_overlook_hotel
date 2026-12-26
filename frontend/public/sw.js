/*
 * MyBooking Overlook — Security-Hardened Static-Only Service Worker (P4-W3-T05)
 *
 * ZERO-TRUST INVARIANTS (T-02 / T-05 / OWASP):
 * - Caches STRICTLY static public assets (manifest, offline fallback, icons,
 *   local hotel photography, immutable /_next/static/* build chunks).
 * - NEVER caches /api/**, /api/auth/**, /api/bff/**, non-GET requests,
 *   cross-origin URLs, Authorization-bearing requests, OIDC callback params,
 *   or authenticated HTML navigation documents.
 * - Strictly honors Cache-Control: no-store and private headers.
 */

const STATIC_CACHE = "overlook-static-v1";
const OFFLINE_URL = "/offline.html";

const PRECACHE_ASSETS = [
  "/manifest.webmanifest",
  OFFLINE_URL,
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

const OIDC_QUERY_PARAMS = ["code", "state", "session_state"];

function isForbiddenPath(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function isAllowedStaticAsset(pathname) {
  if (
    pathname === "/manifest.webmanifest" ||
    pathname === OFFLINE_URL
  ) {
    return true;
  }
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/images/hotel/") ||
    pathname.startsWith("/icons/")
  );
}

function hasOidcCallbackParams(url) {
  return OIDC_QUERY_PARAMS.some((param) => url.searchParams.has(param));
}

function isCacheableResponse(response) {
  if (!response || !response.ok || response.type !== "basic") {
    return false;
  }
  const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
  if (cacheControl.includes("no-store") || cacheControl.includes("private")) {
    return false;
  }
  return true;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (!request || request.method !== "GET") {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly same-origin only
  if (url.origin !== self.location.origin) {
    return;
  }

  // Hard bypass for all API, BFF, and Auth endpoints
  if (isForbiddenPath(url.pathname)) {
    return;
  }

  // Hard bypass for Authorization headers or OIDC callback queries
  if (request.headers.has("authorization") || hasOidcCallbackParams(url)) {
    return;
  }

  // HTML navigations are strictly network-only (zero cached authenticated HTML)
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return (
          cached ||
          new Response("Offline", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      }),
    );
    return;
  }

  // Cache-first strictly for explicit public static asset allowlist
  if (!isAllowedStaticAsset(url.pathname)) {
    return;
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(request).then((networkResponse) => {
        if (isCacheableResponse(networkResponse)) {
          const responseToCache = networkResponse.clone();
          void caches
            .open(STATIC_CACHE)
            .then((cache) => cache.put(request, responseToCache));
        }
        return networkResponse;
      });
    }),
  );
});
