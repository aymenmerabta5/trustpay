import { redactSensitiveText, type SensitiveFinding } from "@repo/modules/privacy";

const FINDING_ORDER: readonly SensitiveFinding["kind"][] = [
  "card",
  "cvv",
  "iban",
  "password",
  "secret",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Defines an own data property so JSON keys such as `__proto__` stay inert. */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isRecord(value)) {
    const clone: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) setOwn(clone, key, cloneValue(entry));
    return clone;
  }
  return value;
}

function recordFindings(
  counts: Map<SensitiveFinding["kind"], number>,
  findings: readonly SensitiveFinding[],
): void {
  for (const finding of findings) {
    counts.set(finding.kind, (counts.get(finding.kind) ?? 0) + finding.count);
  }
}

function redactText(value: string, counts: Map<SensitiveFinding["kind"], number>): string {
  const redacted = redactSensitiveText(value);
  recordFindings(counts, redacted.findings);
  return redacted.text;
}

function redactMessageText(value: string, counts: Map<SensitiveFinding["kind"], number>): string {
  const redacted = redactText(value, counts);
  return value.length > 0 && redacted.length === 0 ? "[REDACTED]" : redacted;
}

function normalizeMessage(value: unknown, counts: Map<SensitiveFinding["kind"], number>): unknown {
  if (typeof value === "string") return redactMessageText(value, counts);
  if (!Array.isArray(value)) return cloneValue(value);
  return value.map((part) => {
    const clone = cloneValue(part);
    if (!isRecord(clone)) return clone;
    if (clone.type === "text" && typeof clone.text === "string") {
      clone.text = redactMessageText(clone.text, counts);
    } else if (clone.type === "file" && typeof clone.filename === "string") {
      clone.filename = redactText(clone.filename, counts);
    }
    return clone;
  });
}

function normalizeClientContext(
  value: unknown,
  counts: Map<SensitiveFinding["kind"], number>,
): unknown {
  if (typeof value === "string") return redactText(value, counts);
  if (Array.isArray(value)) return value.map((entry) => normalizeClientContext(entry, counts));
  if (isRecord(value)) {
    const clone: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      setOwn(clone, key, normalizeClientContext(entry, counts));
    }
    return clone;
  }
  return value;
}

function normalizeInputResponses(
  value: unknown,
  counts: Map<SensitiveFinding["kind"], number>,
): unknown {
  if (!Array.isArray(value)) return cloneValue(value);
  return value.map((entry) => {
    const clone = cloneValue(entry);
    if (isRecord(clone) && typeof clone.text === "string") {
      clone.text = redactText(clone.text, counts);
    }
    return clone;
  });
}

/**
 * Redacts customer-sensitive values from the agent message envelope before it
 * is forwarded upstream. Only `message`, `clientContext` and
 * `inputResponses[].text` are normalized; every other field is copied as-is.
 * The input object is never mutated.
 */
export function normalizeHarnessMessageBody(body: Record<string, unknown>): {
  body: Record<string, unknown>;
  findings: SensitiveFinding[];
} {
  const counts = new Map<SensitiveFinding["kind"], number>();
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (key === "message") {
      setOwn(normalized, key, normalizeMessage(value, counts));
    } else if (key === "clientContext") {
      setOwn(normalized, key, normalizeClientContext(value, counts));
    } else if (key === "inputResponses") {
      setOwn(normalized, key, normalizeInputResponses(value, counts));
    } else {
      setOwn(normalized, key, cloneValue(value));
    }
  }
  return {
    body: normalized,
    findings: FINDING_ORDER.flatMap((kind) => {
      const count = counts.get(kind);
      return count === undefined ? [] : [{ kind, count }];
    }),
  };
}
