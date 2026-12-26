import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { describe, expect, it, vi } from "vitest"

const FRONTEND_ROOT = path.resolve(__dirname, "../..")
const PUBLIC_DIR = path.join(FRONTEND_ROOT, "public")
const ORIGIN = "https://overlook.example"

type Listener = (event: unknown) => void

function loadServiceWorkerHarness() {
  const listeners = new Map<string, Listener>()
  const cacheEntries = new Map<string, Map<string, Response>>()

  const getOrCreateCache = (name: string) => {
    let store = cacheEntries.get(name)
    if (!store) {
      store = new Map<string, Response>()
      cacheEntries.set(name, store)
    }
    return store
  }

  const cacheApi = {
    open: vi.fn(async (name: string) => {
      const store = getOrCreateCache(name)
      return {
        addAll: vi.fn(async (urls: string[]) => {
          for (const u of urls) {
            store.set(`${ORIGIN}${u}`, new Response(`precache:${u}`, { status: 200 }))
          }
        }),
        put: vi.fn(async (req: Request | string, res: Response) => {
          const key = typeof req === "string" ? req : req.url
          store.set(key, res)
        }),
      }
    }),
    match: vi.fn(async (req: Request | string) => {
      const key = typeof req === "string" ? (req.startsWith("http") ? req : `${ORIGIN}${req}`) : req.url
      for (const store of cacheEntries.values()) {
        const hit = store.get(key)
        if (hit) return hit
      }
      return undefined
    }),
    keys: vi.fn(async () => Array.from(cacheEntries.keys())),
    delete: vi.fn(async (name: string) => cacheEntries.delete(name)),
  }

  const fetchMock = vi.fn(async (req: Request | string) => {
    const url = typeof req === "string" ? req : req.url
    return new Response(`net:${url}`, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    })
  })

  const selfMock = {
    location: new URL(ORIGIN),
    skipWaiting: vi.fn(async () => undefined),
    clients: { claim: vi.fn(async () => undefined) },
    addEventListener: (type: string, fn: Listener) => {
      listeners.set(type, fn)
    },
  }

  const swSource = fs.readFileSync(path.join(PUBLIC_DIR, "sw.js"), "utf8")
  vm.runInNewContext(swSource, {
    self: selfMock,
    caches: cacheApi,
    fetch: fetchMock,
    URL,
    Response,
    Headers,
    Promise,
  })

  const dispatchFetch = (
    urlPath: string,
    options: { method?: string; mode?: string; headers?: Record<string, string> } = {},
  ) => {
    const fullUrl = urlPath.startsWith("http") ? urlPath : `${ORIGIN}${urlPath}`
    const headers = new Headers(options.headers ?? {})
    let respondedWith: Promise<Response> | null = null
    const event = {
      request: {
        url: fullUrl,
        method: options.method ?? "GET",
        mode: options.mode ?? "cors",
        headers,
      },
      respondWith: (p: Promise<Response>) => {
        respondedWith = p
      },
    }
    const fetchHandler = listeners.get("fetch")
    if (!fetchHandler) throw new Error("sw.js must register a fetch listener")
    fetchHandler(event)
    return { respondedWith: respondedWith as Promise<Response> | null, event }
  }

  const triggerInstall = async () => {
    const handler = listeners.get("install")
    if (!handler) throw new Error("sw.js must register an install listener")
    let pending: Promise<unknown> = Promise.resolve()
    handler({
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
  }

  const cachedUrls = () =>
    Array.from(cacheEntries.values()).flatMap((store) => Array.from(store.keys()))

  return { dispatchFetch, triggerInstall, cachedUrls, fetchMock, cacheApi, cacheEntries }
}

describe("Security-hardened static-only PWA (P4-W3-T05 / T-02 / T-05)", () => {
  it("provides a valid installable manifest.webmanifest with existing local icon files", () => {
    const manifestPath = path.join(PUBLIC_DIR, "manifest.webmanifest")
    expect(fs.existsSync(manifestPath)).toBe(true)

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      name: string
      short_name: string
      start_url: string
      display: string
      icons: Array<{ src: string; sizes: string; type: string }>
    }
    expect(manifest.name).toBe("MyBooking Overlook")
    expect(manifest.display).toBe("standalone")
    expect(manifest.start_url).toBe("/rooms")
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3)

    for (const icon of manifest.icons) {
      const iconPath = path.join(PUBLIC_DIR, icon.src.replace(/^\//, ""))
      expect(fs.existsSync(iconPath), `Missing icon ${icon.src}`).toBe(true)
    }
  })

  it("provides a self-contained offline.html with zero external URLs", () => {
    const offlinePath = path.join(PUBLIC_DIR, "offline.html")
    expect(fs.existsSync(offlinePath)).toBe(true)
    const html = fs.readFileSync(offlinePath, "utf8")
    expect(html).not.toMatch(/https?:\/\//i)
    expect(html).toContain("offline")
  })

  it.each([
    "/api/bff/rooms",
    "/api/bff/auth/me",
    "/api/bff/dashboard/admin?scope=command",
    "/api/bff/dashboard/staff",
    "/api/auth/login",
    "/api/auth/callback?code=abc&state=xyz",
    "/api/client/reservations",
  ])("unconditionally bypasses %s without calling respondWith or caching", (apiPath) => {
    const harness = loadServiceWorkerHarness()
    const { respondedWith } = harness.dispatchFetch(apiPath)
    expect(respondedWith).toBeNull()
    expect(harness.cachedUrls()).toEqual([])
  })

  it("bypasses non-GET requests, cross-origin URLs, Authorization headers, and OIDC callbacks", () => {
    const harness = loadServiceWorkerHarness()
    expect(harness.dispatchFetch("/images/hotel/hero-overlook.jpg", { method: "POST" }).respondedWith).toBeNull()
    expect(harness.dispatchFetch("https://evil.example/images/hotel/hero-overlook.jpg").respondedWith).toBeNull()
    expect(
      harness.dispatchFetch("/images/hotel/hero-overlook.jpg", {
        headers: { authorization: "Bearer should-never-cache" },
      }).respondedWith,
    ).toBeNull()
    expect(harness.dispatchFetch("/rooms?code=123&state=abc").respondedWith).toBeNull()
    expect(harness.cachedUrls()).toEqual([])
  })

  it("keeps HTML navigations strictly network-only and falls back to /offline.html when offline", async () => {
    const harness = loadServiceWorkerHarness()
    await harness.triggerInstall()
    const beforeUrls = harness.cachedUrls()

    const onlineNav = harness.dispatchFetch("/my-reservations", { mode: "navigate" })
    expect(onlineNav.respondedWith).not.toBeNull()
    const onlineRes = await onlineNav.respondedWith!
    expect(await onlineRes.text()).toContain("net:")
    expect(harness.cachedUrls()).toEqual(beforeUrls)

    harness.fetchMock.mockRejectedValueOnce(new TypeError("Network offline"))
    const offlineNav = harness.dispatchFetch("/my-reservations", { mode: "navigate" })
    const offlineRes = await offlineNav.respondedWith!
    expect(await offlineRes.text()).toBe("precache:/offline.html")
  })

  it("caches allowed static assets only when response is ok, basic, and lacks no-store/private", async () => {
    const harness = loadServiceWorkerHarness()

    // Allowed basic response IS cached
    const okRes = Object.defineProperty(
      new Response("img-bytes", {
        status: 200,
        headers: { "Cache-Control": "public, max-age=31536000, immutable" },
      }),
      "type",
      { value: "basic" },
    )
    harness.fetchMock.mockReset()
    harness.fetchMock.mockResolvedValueOnce(okRes)

    const staticHit = harness.dispatchFetch("/images/hotel/hero-overlook.jpg")
    expect(staticHit.respondedWith).not.toBeNull()
    await staticHit.respondedWith
    await new Promise((r) => setTimeout(r, 10))
    expect(harness.cachedUrls()).toContain(`${ORIGIN}/images/hotel/hero-overlook.jpg`)

    // Cache-Control: no-store MUST NOT be cached even on a static path
    const noStoreRes = Object.defineProperty(
      new Response("secret", {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }),
      "type",
      { value: "basic" },
    )
    harness.fetchMock.mockResolvedValueOnce(noStoreRes)

    const denied = harness.dispatchFetch("/_next/static/chunks/dynamic.js")
    await denied.respondedWith
    await new Promise((r) => setTimeout(r, 10))
    expect(harness.cachedUrls()).not.toContain(`${ORIGIN}/_next/static/chunks/dynamic.js`)
  })
})
