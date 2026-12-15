import { describe, expect, it } from "vitest";
import { formatStructuredLog, redactForLogging, scrubString } from "@/lib/bff/logger";

describe("BFF SIEM-ready structured JSON logger & secret redaction", () => {
  it("emits single-line JSON with standard SIEM fields", () => {
    const line = formatStructuredLog("info", "bff_proxy_completed", {
      requestId: "req_12345678",
      method: "GET",
      path: "/api/rooms",
      status: 200,
      durationMs: 14,
    });

    expect(line).not.toContain("\n");
    expect(line).not.toContain("\r");

    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(parsed.service).toBe("mybooking-bff");
    expect(parsed.level).toBe("info");
    expect(parsed.event).toBe("bff_proxy_completed");
    expect(parsed.requestId).toBe("req_12345678");
    expect(parsed.status).toBe(200);
    expect(parsed.durationMs).toBe(14);
    expect(typeof parsed.timestamp).toBe("string");
  });

  it("redacts sensitive secret and PII keys recursively", () => {
    const syntheticJwt = ["eyJ", "header123", ".", "payload123", ".", "signature123"].join("");
    const scrubbed = redactForLogging({
      requestId: "req_abc12345",
      authorization: "Bearer top-secret-token",
      cookie: "__Host-bm_session=secret-sid",
      access_token: syntheticJwt,
      refresh_token: "rt_secret",
      csrfSecret: "csrf_secret_hex",
      password: "SuperSecretPassword!123",
      email: "guest@overlook.example",
      phone: "+1-555-0199",
      nested: {
        id_token: "id_tok_secret",
        code_verifier: "pkce_verifier_secret",
        safeField: "OVLK-01",
      },
    }) as Record<string, unknown>;

    expect(scrubbed.requestId).toBe("req_abc12345");
    expect(scrubbed.authorization).toBe("[REDACTED]");
    expect(scrubbed.cookie).toBe("[REDACTED]");
    expect(scrubbed.access_token).toBe("[REDACTED]");
    expect(scrubbed.refresh_token).toBe("[REDACTED]");
    expect(scrubbed.csrfSecret).toBe("[REDACTED]");
    expect(scrubbed.password).toBe("[REDACTED]");
    expect(scrubbed.email).toBe("[REDACTED]");
    expect(scrubbed.phone).toBe("[REDACTED]");
    expect((scrubbed.nested as Record<string, unknown>).id_token).toBe("[REDACTED]");
    expect((scrubbed.nested as Record<string, unknown>).code_verifier).toBe("[REDACTED]");
    expect((scrubbed.nested as Record<string, unknown>).safeField).toBe("OVLK-01");
  });

  it("masks raw JWTs, Bearer tokens, and emails inside free-text strings and escapes CRLF", () => {
    const rawJwt = ["eyJ", "header123", ".", "payload123", ".", "signature123"].join("");
    const scrubbed = scrubString(
      `Upstream failed for admin@overlook.example with Bearer abcdef123456 and jwt=${rawJwt}`,
    );
    expect(scrubbed).not.toContain("admin@overlook.example");
    expect(scrubbed).not.toContain("abcdef123456");
    expect(scrubbed).not.toContain(rawJwt);
    expect(scrubbed).toContain("[REDACTED_EMAIL]");
    expect(scrubbed).toContain("Bearer [REDACTED]");
    expect(scrubbed).toContain("[REDACTED_JWT]");

    const crlfLine = formatStructuredLog("warn", "user_input\r\nFAKE_LOG_LINE", {
      detail: "line1\r\nline2",
    });
    expect(crlfLine).not.toContain("\n");
    expect(crlfLine).not.toContain("\r");
    expect(() => JSON.parse(crlfLine)).not.toThrow();
  });
});
