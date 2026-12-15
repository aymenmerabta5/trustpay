// Privacy retention and role-based redaction helpers for TrustPay risk data.
//
// Pure module: no `server-only`, DB or network imports. `node:crypto` is used
// only for one-way identifier hashing. The retention values below are policy
// defaults for this simulation, not legal advice; see
// `docs/trustpay/PRIVACY-COMPLIANCE.md` for the framework mapping.

import { createHash } from "node:crypto";
import { resolvePrivacyPepper } from "./pepper";

export type DataCategory = "identifier" | "payment" | "device" | "decision" | "label" | "audit";

export interface RetentionRule {
  category: DataCategory;
  retentionDays: number;
  legalBasis: string;
  notes: string;
}

/**
 * Default retention windows, in days, per data category.
 *
 * These are product policy defaults for the simulated TrustPay platform. A
 * deployment must reconcile them with its own legal basis, regulator guidance
 * and legal holds; a hold always overrides scheduled deletion.
 */
export const RETENTION_POLICY: Record<DataCategory, RetentionRule> = {
  identifier: {
    category: "identifier",
    retentionDays: 730,
    legalBasis: "Law 18-07 (personal data protection); payment-service contract necessity",
    notes:
      "Customer, payer and merchant identifiers are kept for 2 years after last activity, then deleted or anonymised unless a legal hold applies.",
  },
  payment: {
    category: "payment",
    retentionDays: 3650,
    legalBasis:
      "Accounting and banking record-keeping duties; Banque d'Algérie payment-system rules",
    notes:
      "Payment and ledger evidence is kept for 10 years to support disputes, tax review and supervisory examination; keep only the minimum needed.",
  },
  device: {
    category: "device",
    retentionDays: 730,
    legalBasis: "Law 18-07; fraud-prevention legitimate interest",
    notes:
      "Device, IP and session signals are kept for 2 years. Analytics use pseudonymised values; raw identifiers are never model features.",
  },
  decision: {
    category: "decision",
    retentionDays: 1825,
    legalBasis: "Fraud-prevention legitimate interest; dispute evidence; CTRF AML/CFT reporting",
    notes:
      "Fraud decisions, scores and reason codes are kept for 5 years as the audit trail for reviewed or blocked payments.",
  },
  label: {
    category: "label",
    retentionDays: 1825,
    legalBasis: "Fraud model governance; CTRF AML/CFT reporting",
    notes:
      "Analyst dispositions and final labels are kept for 5 years; the decision log is append-only and labels are never written back into training data.",
  },
  audit: {
    category: "audit",
    retentionDays: 1825,
    legalBasis: "Accountability and security; Law 18-07; CTRF record-keeping",
    notes:
      "Access, admin and decision-log audit events are kept for 5 years. Security-incident evidence may be held longer under legal hold.",
  },
};

/**
 * One-way SHA-256 hash of an identifier, returned as lowercase hex.
 *
 * A pepper is accepted only as a caller-supplied parameter (read it from the
 * deployment's secret manager); never hardcode a secret here. An empty or
 * omitted pepper hashes the raw value alone, which is still one-way but
 * vulnerable to dictionary attacks on low-entropy identifiers such as emails.
 */
export function hashIdentifier(raw: string, pepper?: string): string {
  const hash = createHash("sha256");
  if (pepper) {
    hash.update(pepper, "utf8");
    hash.update("\0", "utf8");
  }
  hash.update(raw, "utf8");
  return hash.digest("hex");
}

/**
 * Whether a record of `recordAgeDays` may still be retained for `category`.
 *
 * The boundary is inclusive: a record exactly at `retentionDays` is retained;
 * one day later it is not. Negative or non-finite ages are rejected rather
 * than silently treated as fresh.
 */
export function canRetain(category: DataCategory, recordAgeDays: number): boolean {
  const rule = RETENTION_POLICY[category];
  if (!rule || !Number.isFinite(recordAgeDays) || recordAgeDays < 0) return false;
  return recordAgeDays <= rule.retentionDays;
}

/**
 * Mask an identifier while keeping a short prefix and suffix for support
 * correlation. The middle is always replaced, so the original value can never
 * be reconstructed from the output.
 */
export function maskIdentifier(value: string): string {
  const source = value.trim();
  if (source.length === 0) return "";
  if (source.length <= 4) return "***";

  const prefixLength = source.length >= 12 ? 4 : source.length >= 8 ? 2 : 1;
  const suffixLength = source.length >= 12 ? 3 : source.length >= 8 ? 2 : 1;
  return `${source.slice(0, prefixLength)}***${source.slice(-suffixLength)}`;
}

export type RedactionRole = "analyst" | "supervisor" | "auditor" | "customer";

type FieldClass =
  | "identifier"
  | "secret"
  | "outcome"
  | "model"
  | "operational"
  | "analyst"
  | "other";

// A field or nested key whose tokenized name contains one of these segments is
// treated as a secret and dropped for every role, at every depth: password,
// passwd, secret, pepper, api/private key, credential(s), token, authorization,
// cookie. Matching is on tokenized name segments, so `apiKey`, `authToken` and
// `sessionCookie` are covered while e.g. `keyboard` is not.
const SECRET_TOKENS = new Set([
  "password",
  "passwd",
  "secret",
  "pepper",
  "apikey",
  "privatekey",
  "key",
  "credential",
  "credentials",
  "token",
  "authorization",
  "cookie",
]);

const IDENTIFIER_TOKENS = new Set([
  "id",
  "ids",
  "identifier",
  "iban",
  "phone",
  "email",
  "msisdn",
  "card",
  "pan",
  "ip",
  "address",
  "wallet",
  "account",
  "fingerprint",
  "nin",
  "ssn",
  "passport",
  "name",
  "session",
]);

// Outcome tokens describe the decision result; they are the decision fields a
// customer may see.
const OUTCOME_TOKENS = new Set([
  "decision",
  "action",
  "status",
  "label",
  "disposition",
  "outcome",
  "reason",
  "reasons",
  "severity",
  "resolution",
]);

// Model-internal tokens expose how the score was produced. They are never
// returned to a customer, who only receives the outcome.
const MODEL_INTERNAL_TOKENS = new Set([
  "score",
  "threshold",
  "modelversion",
  "version",
  "confidence",
]);

const OPERATIONAL_TOKENS = new Set([
  "amount",
  "currency",
  "channel",
  "band",
  "loss",
  "sector",
  "wilaya",
  "hour",
  "velocity",
  "count",
  "days",
  "age",
  "os",
  "created",
  "updated",
  "occurred",
  "flagged",
  "decided",
  "resolved",
  "timestamp",
  "pins",
  "method",
]);

const ANALYST_TOKENS = new Set([
  "analyst",
  "note",
  "notes",
  "comment",
  "comments",
  "assignee",
  "memo",
  "internal",
  "reviewer",
  "override",
  "escalation",
]);

const ROLE_ACCESS: Record<RedactionRole, ReadonlySet<FieldClass>> = {
  customer: new Set<FieldClass>(["outcome", "operational"]),
  auditor: new Set<FieldClass>(["outcome", "model", "operational", "identifier"]),
  analyst: new Set<FieldClass>(["outcome", "model", "operational", "analyst", "identifier"]),
  supervisor: new Set<FieldClass>([
    "outcome",
    "model",
    "operational",
    "analyst",
    "identifier",
    "other",
  ]),
};

function tokensOf(field: string): string[] {
  return field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((token) => token.toLowerCase());
}

function classifyField(field: string): FieldClass {
  const tokens = tokensOf(field);
  const last = tokens.at(-1);

  if (tokens.some((token) => SECRET_TOKENS.has(token))) return "secret";
  if (last === "id" || last === "ids" || tokens.some((token) => IDENTIFIER_TOKENS.has(token))) {
    return "identifier";
  }
  if (tokens.some((token) => ANALYST_TOKENS.has(token))) return "analyst";
  // Model-internal wins over outcome when a name carries both, so a field such
  // as `confidenceLabel` is never mistaken for a customer-visible outcome.
  if (tokens.some((token) => MODEL_INTERNAL_TOKENS.has(token))) return "model";
  if (tokens.some((token) => OUTCOME_TOKENS.has(token))) return "outcome";
  if (tokens.some((token) => OPERATIONAL_TOKENS.has(token))) return "operational";
  return "other";
}

function stringValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    try {
      return JSON.stringify(value) ?? "";
    } catch {
      return String(value);
    }
  }
  return String(value);
}

const DROP = Symbol("drop");

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Recursively copy a nested value, dropping secret-named keys and functions.
 *
 * Only plain objects and arrays are traversed; other objects (Date, Map, class
 * instances) are returned as-is. Object keys are read as own enumerable
 * properties and classified with the same tokenizer as top-level fields, so
 * `apiToken`, `authorization`, `cookie`, `credential`, `password`, `secret` and
 * `key` are removed at every depth. Cycles are dropped, and `DROP` signals that
 * the value itself must be omitted.
 */
function sanitizeValue(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "function") return DROP;

  if (Array.isArray(value)) {
    if (seen.has(value)) return DROP;
    seen.add(value);
    const items: unknown[] = [];
    for (const item of value) {
      const sanitized = sanitizeValue(item, seen);
      if (sanitized !== DROP) items.push(sanitized);
    }
    seen.delete(value);
    return items;
  }

  if (isPlainObject(value)) {
    if (seen.has(value)) return DROP;
    seen.add(value);
    const copy: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      if (key === "__proto__" || classifyField(key) === "secret") continue;
      const sanitized = sanitizeValue(nested, seen);
      if (sanitized !== DROP) copy[key] = sanitized;
    }
    seen.delete(value);
    return copy;
  }

  return value;
}

/**
 * Project `record` down to the fields `role` may see.
 *
 * `fields` is the requested projection (normally every field of the record).
 * The role matrix is:
 *   - customer: outcome/operational fields only; identifiers, model-internal
 *     fields (score, thresholds, model version, confidence) and analyst notes
 *     are not returned at all;
 *   - auditor: outcome/model/operational fields plus identifiers, masked;
 *   - analyst: auditor access plus analyst notes, identifiers masked;
 *   - supervisor: every non-secret field, identifiers hashed.
 *
 * Only own properties of `record` are read. Identifier values are always
 * replaced (never returned raw) and secret-like fields (tokens, passwords,
 * keys, cookies, peppers) are dropped for every role, including inside nested
 * plain objects and arrays. Functions are never returned. The optional
 * `pepper` is a caller-supplied secret passed to `hashIdentifier` for
 * supervisor hashing; never hardcode it here. When a supervisor projection is
 * requested without one, the deployment pepper is resolved from server
 * configuration instead of silently hashing the raw value unpeppered: in
 * production a missing pepper fails closed with `PrivacyConfigError`, while
 * development/test keep the documented fallback. Transformed identifier values
 * are strings, so use the result for display/export only.
 */
export function redactForRole<T extends Record<string, unknown>>(
  record: T,
  role: RedactionRole,
  fields: readonly (keyof T)[],
  pepper?: string,
): Partial<T> {
  const allowed = ROLE_ACCESS[role];
  const result: Partial<T> = {};
  const seen = new WeakSet<object>();
  const supervisorPepper = (): string | undefined => pepper ?? resolvePrivacyPepper().pepper;

  for (const field of fields) {
    if (!Object.hasOwn(record, field)) continue;

    const fieldClass = classifyField(String(field));
    if (fieldClass === "secret" || !allowed.has(fieldClass)) continue;

    const value = record[field];
    if (fieldClass === "identifier") {
      const text = stringValue(value);
      const transformed =
        role === "supervisor"
          ? hashIdentifier(text, supervisorPepper())
          : role === "auditor" || role === "analyst"
            ? maskIdentifier(text)
            : "";
      // Customer access excludes identifiers, so `transformed` is never empty
      // for the roles that reach this branch.
      result[field] = transformed as T[keyof T];
      continue;
    }

    const sanitized = sanitizeValue(value, seen);
    if (sanitized === DROP) continue;
    result[field] = sanitized as T[keyof T];
  }

  return result;
}
