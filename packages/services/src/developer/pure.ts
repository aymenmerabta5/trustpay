// Pure helpers: no `server-only`, no DB imports — directly `bun test`-able
// (same convention as `ledger/pure.ts`).

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { API_KEY_SCOPES, WEBHOOK_EVENT_TYPES, WEBHOOK_WILDCARD_EVENT } from "./contracts";
import { DeveloperError } from "./errors";

export const API_KEY_PREFIX = "tp_test_";
const KEY_VISIBLE_PREFIX_LENGTH = 20;

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Generates a new plaintext API key secret (`tp_test_…`). */
export function generateApiKeySecret(): string {
  return `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
}

/** Generates a new webhook signing secret (`whsec_…`). */
export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(32).toString("base64url")}`;
}

/** The non-secret prefix stored/displayed for a key (e.g. `tp_test_ab12cd`). */
export function apiKeyPrefixOf(secret: string): string {
  return secret.slice(0, KEY_VISIBLE_PREFIX_LENGTH);
}

/** SHA-256 hash stored at rest for a presented key secret. */
export function hashApiKeySecret(secret: string): string {
  return sha256Hex(secret);
}

export function normalizeApiKeyScopes(scopes: readonly string[] | undefined): string[] {
  if (!scopes || scopes.length === 0) return ["read"];
  const allowed = new Set<string>(API_KEY_SCOPES);
  const normalized = [...new Set(scopes.map((scope) => scope.trim().toLowerCase()))];
  if (normalized.some((scope) => !allowed.has(scope))) {
    throw new DeveloperError(
      "DEVELOPER_INVALID_INPUT",
      `API key scopes must be a subset of: ${API_KEY_SCOPES.join(", ")}`,
    );
  }
  return normalized;
}

export function isKnownWebhookEvent(eventType: string): boolean {
  return (
    eventType === WEBHOOK_WILDCARD_EVENT ||
    (WEBHOOK_EVENT_TYPES as readonly string[]).includes(eventType)
  );
}

export function normalizeWebhookEvents(events: readonly string[] | undefined): string[] {
  if (!events || events.length === 0) return [WEBHOOK_WILDCARD_EVENT];
  const normalized = [...new Set(events.map((event) => event.trim()))];
  if (normalized.length > 64 || normalized.some((event) => !event || event.length > 128)) {
    throw new DeveloperError("DEVELOPER_INVALID_INPUT", "Webhook events are invalid");
  }
  for (const event of normalized) {
    if (!isKnownWebhookEvent(event)) {
      throw new DeveloperError("DEVELOPER_INVALID_INPUT", `Unknown webhook event type: ${event}`);
    }
  }
  return normalized;
}

export function assertWebhookUrl(url: string): string {
  const trimmed = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new DeveloperError("DEVELOPER_INVALID_INPUT", "Webhook URL is invalid");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new DeveloperError("DEVELOPER_INVALID_INPUT", "Webhook URL must use http or https");
  }
  return trimmed;
}

export function endpointSubscribed(events: readonly string[], eventType: string): boolean {
  return events.includes(WEBHOOK_WILDCARD_EVENT) || events.includes(eventType);
}

// --- Webhook signing (HMAC-SHA256) ---------------------------------------

export interface WebhookSignatureParts {
  timestamp: string;
  signature: string;
}

export function signWebhookPayload(
  secret: string,
  payloadBody: string,
  timestamp: string = new Date().toISOString(),
): WebhookSignatureParts {
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${payloadBody}`, "utf8")
    .digest("hex");
  return { timestamp, signature };
}

export function formatWebhookSignatureHeader(parts: WebhookSignatureParts): string {
  return `t=${parts.timestamp},v1=${parts.signature}`;
}

/** Verifies a signature header produced by `formatWebhookSignatureHeader`
 *  (also accepts a bare hex digest or `sha256=<hex>`). Tampering with the
 *  body, timestamp or secret yields `false`. */
export function verifyWebhookSignature(
  secret: string,
  payloadBody: string,
  header: string,
): boolean {
  const match =
    /(?:^|,)v1=([0-9a-f]{64})/i.exec(header) ??
    /(?:^|,)sha256=([0-9a-f]{64})/i.exec(header) ??
    /^([0-9a-f]{64})$/i.exec(header.trim());
  const presented = match?.[1]?.toLowerCase();
  if (!presented) return false;
  const timestampMatch = /(?:^|,)t=([^,]+)/.exec(header);
  // Bare-hex form signs the body alone (no timestamp envelope).
  const expectedHex = timestampMatch
    ? createHmac("sha256", secret)
        .update(`${timestampMatch[1]}.${payloadBody}`, "utf8")
        .digest("hex")
    : createHmac("sha256", secret).update(payloadBody, "utf8").digest("hex");
  const expected = Buffer.from(expectedHex, "hex");
  const actual = Buffer.from(presented, "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// --- Webhook secret encryption at rest (AES-256-GCM) ---------------------

function encryptionKey(encryptionKeyValue: string): Buffer {
  return createHash("sha256").update(encryptionKeyValue, "utf8").digest();
}

export function encryptWebhookSecret(secret: string, encryptionKeyValue: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(encryptionKeyValue), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptWebhookSecret(encrypted: string, encryptionKeyValue: string): string {
  const parts = encrypted.split(".");
  // Legacy/plain demo secrets (seed data) are stored without envelope.
  if (parts.length !== 3) return encrypted;
  const [ivB64, tagB64, dataB64] = parts as [string, string, string];
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(encryptionKeyValue),
    Buffer.from(ivB64, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

// --- Statement math + export formatting ----------------------------------

export interface StatementLineLike {
  amountMinor: number;
  balanceAfterMinor: number;
}

export function computeStatementTotals(lines: readonly StatementLineLike[]): {
  inMinor: number;
  outMinor: number;
} {
  let inMinor = 0;
  let outMinor = 0;
  for (const line of lines) {
    if (line.amountMinor > 0) inMinor += line.amountMinor;
    else if (line.amountMinor < 0) outMinor += -line.amountMinor;
  }
  return { inMinor, outMinor };
}

/** Opening balance implied by the first line (balanceAfter − amount). */
export function openingMinorFromLines(
  lines: readonly StatementLineLike[],
  fallbackOpeningMinor: number,
): number {
  const first = lines[0];
  return first ? first.balanceAfterMinor - first.amountMinor : fallbackOpeningMinor;
}

export function closingMinorFromLines(
  lines: readonly StatementLineLike[],
  fallbackClosingMinor: number,
): number {
  const last = lines[lines.length - 1];
  return last ? last.balanceAfterMinor : fallbackClosingMinor;
}

export function escapeCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildStatementCsv(input: {
  currency: string;
  walletId: string;
  from: Date;
  to: Date;
  openingMinor: number;
  closingMinor: number;
  lines: readonly {
    id: string;
    createdAt: Date;
    kind: string;
    amountMinor: number;
    balanceAfterMinor: number;
    referenceType: string | null;
    referenceId: string | null;
  }[];
}): string {
  const { inMinor, outMinor } = computeStatementTotals(input.lines);
  const rows: string[] = [
    "id,created_at,kind,amount_minor,currency,balance_after_minor,reference_type,reference_id",
    ...input.lines.map((line) =>
      [
        line.id,
        line.createdAt.toISOString(),
        line.kind,
        line.amountMinor,
        input.currency,
        line.balanceAfterMinor,
        line.referenceType ?? "",
        line.referenceId ?? "",
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
    `# wallet_id=${input.walletId};from=${input.from.toISOString()};to=${input.to.toISOString()};opening_minor=${input.openingMinor};in_minor=${inMinor};out_minor=${outMinor};closing_minor=${input.closingMinor}`,
  ];
  return `${rows.join("\n")}\n`;
}

// --- Statement ids ---------------------------------------------------------

export interface StatementIdPayload {
  walletId: string;
  currency: string;
  from: string;
  to: string;
}

export function encodeStatementId(payload: StatementIdPayload): string {
  return `stmt_${Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")}`;
}

export function decodeStatementId(id: string): StatementIdPayload | null {
  if (!id.startsWith("stmt_")) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(id.slice(5), "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    const { walletId, currency, from, to } = parsed as Record<string, unknown>;
    if (
      typeof walletId !== "string" ||
      typeof currency !== "string" ||
      typeof from !== "string" ||
      typeof to !== "string"
    ) {
      return null;
    }
    return { walletId, currency, from, to };
  } catch {
    return null;
  }
}

/** UTC month window `[start, end)` for a given year/month. */
export function monthWindow(year: number, month: number): { start: Date; end: Date } {
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
  };
}
