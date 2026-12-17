import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  API_BASE_URL,
  ApiError,
  adminEmployeesApi,
  apiClient,
  employeeApi,
  eventApi,
  reservationApi,
} from "@/lib/api";
import { getCsrfToken, setCsrfToken } from "@/lib/csrf-memory";

const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function collectSourceFiles(dir: string, results: string[] = []): string[] {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules" || entry.name === ".next") {
        continue;
      }
      collectSourceFiles(full, results);
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("BFF API client runtime security contract (T-04, T-05, T-11)", () => {
  afterEach(() => {
    setCsrfToken(null);
    vi.restoreAllMocks();
  });

  it("uses relative /api/bff base URL and sends credentials: include + no-store on GET without Bearer or CSRF headers", async () => {
    expect(API_BASE_URL).toBe("/api/bff");
    setCsrfToken("in-memory-csrf-token-value");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ content: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await apiClient.get("/rooms");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/bff/rooms");
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("include");
    expect(init.cache).toBe("no-store");

    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
    expect(headers["X-CSRF-Token"]).toBeUndefined();
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
    "attaches in-memory X-CSRF-Token and credentials: include on %s mutations",
    async (method) => {
      setCsrfToken("csrf-bound-token-123");

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      if (method === "POST") await apiClient.post("/client/reservations", { checkIn: "2026-12-10" });
      if (method === "PUT") await apiClient.put("/auth/profile", { firstName: "Jane" });
      if (method === "PATCH") await apiClient.patch("/announcements/abc", { title: "Update" });
      if (method === "DELETE") await apiClient.delete("/rooms/01950000-0000-7000-8000-000000000001");

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(init.credentials).toBe("include");
      const headers = init.headers as Record<string, string>;
      expect(headers["X-CSRF-Token"]).toBe("csrf-bound-token-123");
      expect(headers.Authorization).toBeUndefined();
    },
  );

  it("clears in-memory CSRF token and throws ApiError(401) on 401 SESSION_EXPIRED", async () => {
    setCsrfToken("active-csrf-token");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: "SESSION_EXPIRED" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiClient.get("/auth/me")).rejects.toThrow(ApiError);
    expect(getCsrfToken()).toBeNull();
  });

  it("routes domain API methods to /api/bff with string UUIDv7 publicId paths", async () => {
    setCsrfToken("csrf-uuid-test");
    const uuid = "01950000-0000-7000-8000-000000000042";

    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await reservationApi.cancelReservation(uuid);
    await employeeApi.updateTask(uuid, { status: "DONE" });
    await eventApi.getEventsByInstallation(uuid);
    await adminEmployeesApi.getEmployeeById(uuid);

    const calledUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(calledUrls).toEqual([
      `/api/bff/client/reservations/${uuid}`,
      `/api/bff/employee/tasks/${uuid}`,
      `/api/bff/events/by-installation/${uuid}?page=0&size=20`,
      `/api/bff/admin/employees/${uuid}`,
    ]);
  });
});

describe("Frontend static security audit (T-05, T-11, T-13)", () => {
  const appFiles = collectSourceFiles(path.join(FRONTEND_ROOT, "app"));
  const componentFiles = collectSourceFiles(path.join(FRONTEND_ROOT, "components"));
  const libFiles = collectSourceFiles(path.join(FRONTEND_ROOT, "lib"));
  const allSourceFiles = [...appFiles, ...componentFiles, ...libFiles];

  const clientOnlyFiles = allSourceFiles.filter((filePath) => {
    const rel = path.relative(FRONTEND_ROOT, filePath).replace(/\\/g, "/");
    return !rel.startsWith("lib/bff/") && !rel.startsWith("app/api/");
  });

  it("has zero localStorage or sessionStorage references anywhere in frontend source code", () => {
    const violations: string[] = [];
    for (const file of allSourceFiles) {
      const content = fs.readFileSync(file, "utf8");
      if (/\b(localStorage|sessionStorage)\b/.test(content)) {
        violations.push(path.relative(FRONTEND_ROOT, file));
      }
    }
    expect(violations).toEqual([]);
  });

  it("has eradicated legacy auth duplicates, mock backdoor credentials, and debug routes", () => {
    const forbiddenFiles = [
      "lib/auth-context.tsx",
      "components/auth-context.tsx",
      "components/employee-auth-context.tsx",
      "lib/api-test.ts",
      "app/api/mock/route.ts",
      "app/debug-auth/page.tsx",
      "app/debug-login/page.tsx",
      "app/debug-cors/page.tsx",
      "app/debug-detailed/page.tsx",
      "app/test-api/page.tsx",
      "app/test-connection/page.tsx",
    ];

    for (const rel of forbiddenFiles) {
      expect(fs.existsSync(path.join(FRONTEND_ROOT, rel)), `${rel} must be deleted`).toBe(false);
    }

    const forbiddenPatterns = [
      /employee123/i,
      /employee@company\.com/i,
      /\/debug-login/i,
      /\/debug-auth/i,
      /\/api\/mock/i,
    ];

    const violations: string[] = [];
    for (const file of allSourceFiles) {
      const content = fs.readFileSync(file, "utf8");
      for (const pattern of forbiddenPatterns) {
        if (pattern.test(content)) {
          violations.push(`${path.relative(FRONTEND_ROOT, file)} matched ${pattern}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("has zero direct localhost:8080 calls or browser Authorization: Bearer headers in client files", () => {
    const violations: string[] = [];
    for (const file of clientOnlyFiles) {
      const content = fs.readFileSync(file, "utf8");
      if (/localhost:8080/i.test(content)) {
        violations.push(`${path.relative(FRONTEND_ROOT, file)} references localhost:8080`);
      }
      if (/Bearer\s+\$|['"]Authorization['"]\s*:\s*`Bearer/i.test(content)) {
        violations.push(`${path.relative(FRONTEND_ROOT, file)} attaches browser Bearer header`);
      }
    }
    expect(violations).toEqual([]);
  });
});
