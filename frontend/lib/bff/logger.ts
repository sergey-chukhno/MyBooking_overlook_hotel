import "server-only";

export type BffLogLevel = "info" | "warn" | "error";

const SENSITIVE_KEY_PATTERN =
  /^(?:authorization|cookie|set-cookie|access_?token|refresh_?token|id_?token|csrf_?secret|csrf_?token|x-csrf-token|password|passwd|secret|token|code_?verifier|email|phone|address|birth_?date|date_?of_?birth|ssn|passport)$/i;

const JWT_PATTERN = /eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/g;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const MAX_SCRUB_DEPTH = 6;

export function scrubString(input: string): string {
  return input
    .replace(JWT_PATTERN, "[REDACTED_JWT]")
    .replace(BEARER_PATTERN, "Bearer [REDACTED]")
    .replace(EMAIL_PATTERN, "[REDACTED_EMAIL]");
}

export function redactForLogging(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (depth > MAX_SCRUB_DEPTH) {
    return "[TRUNCATED]";
  }
  if (typeof value === "string") {
    return scrubString(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactForLogging(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = redactForLogging(entry, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export function formatStructuredLog(
  level: BffLogLevel,
  event: string,
  fields: Record<string, unknown> = {},
): string {
  const scrubbed = redactForLogging(fields) as Record<string, unknown>;
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: "mybooking-bff",
    event: scrubString(event),
    ...scrubbed,
  };
  return JSON.stringify(payload);
}

export function logBffEvent(
  level: BffLogLevel,
  event: string,
  fields: Record<string, unknown> = {},
): void {
  const line = formatStructuredLog(level, event, fields);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}
