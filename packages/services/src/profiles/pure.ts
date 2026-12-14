// Leaf module: no `server-only` and no database imports, so the pure
// username / KYC / contact rules are directly testable with `bun test`
// (same convention as `ledger/pure.ts`).

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;

/** `@username` shape: starts with a letter, ends alphanumeric, `_` inside. */
const USERNAME_PATTERN = /^[a-z][a-z0-9_]*[a-z0-9]$/;

export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "admin",
  "administrator",
  "support",
  "helpdesk",
  "help",
  "trustpay",
  "official",
  "staff",
  "team",
  "security",
  "billing",
  "payments",
  "payment",
  "wallet",
  "system",
  "root",
  "bot",
  "api",
  "www",
  "mail",
  "email",
  "contact",
  "about",
  "login",
  "logout",
  "signup",
  "register",
  "signin",
  "dashboard",
  "settings",
  "profile",
  "profiles",
  "kyc",
  "verify",
  "verified",
  "null",
  "undefined",
  "owner",
  "legal",
  "abuse",
  "fraud",
  "risk",
  "lab",
  "test",
  "demo",
  "money",
  "cash",
  "bank",
]);

const RESERVED_SUBSTRINGS = ["trustpay", "admin", "support", "official"] as const;

export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@+/, "").toLowerCase();
}

export type UsernameValidation =
  | { ok: true; username: string }
  | {
      ok: false;
      username: string;
      reason: "empty" | "too_short" | "too_long" | "invalid_format" | "reserved";
    };

export function validateUsername(input: string): UsernameValidation {
  const username = normalizeUsername(input);
  if (username.length === 0) return { ok: false, username, reason: "empty" };
  if (username.length < USERNAME_MIN_LENGTH) return { ok: false, username, reason: "too_short" };
  if (username.length > USERNAME_MAX_LENGTH) return { ok: false, username, reason: "too_long" };
  if (!USERNAME_PATTERN.test(username)) return { ok: false, username, reason: "invalid_format" };
  if (
    RESERVED_USERNAMES.has(username) ||
    RESERVED_SUBSTRINGS.some((part) => username.includes(part))
  ) {
    return { ok: false, username, reason: "reserved" };
  }
  return { ok: true, username };
}

// ---------------------------------------------------------------------------
// KYC state machine
// ---------------------------------------------------------------------------

export const KYC_STATUSES = ["not_submitted", "pending", "verified", "rejected"] as const;
export type KycStatusValue = (typeof KYC_STATUSES)[number];

export const KYC_DOCUMENT_STATUSES = ["pending", "approved", "rejected"] as const;
export type KycDocumentStatus = (typeof KYC_DOCUMENT_STATUSES)[number];

export type KycLevel = "none" | "basic";

/**
 * Explicit transition table. `submit` may be repeated while pending (extra
 * documents) and after rejection; a verified profile is terminal for
 * submission. Document decisions only apply to `pending` documents.
 */
export const KYC_TRANSITIONS = {
  submit: {
    not_submitted: "pending",
    pending: "pending",
    rejected: "pending",
  },
  approveDocument: { pending: "approved" },
  rejectDocument: { pending: "rejected" },
} as const;

export function canSubmitKycDocument(profileStatus: string): boolean {
  return profileStatus in KYC_TRANSITIONS.submit;
}

export function nextDocumentStatus(
  documentStatus: string,
  decision: "approve" | "reject",
): KycDocumentStatus | null {
  const table =
    decision === "approve" ? KYC_TRANSITIONS.approveDocument : KYC_TRANSITIONS.rejectDocument;
  const next = (table as Readonly<Record<string, string>>)[documentStatus];
  return next === "approved" || next === "rejected" ? next : null;
}

/**
 * Profile status after an admin decision on one document. Approving any
 * document verifies the profile; rejecting only rejects the profile when no
 * other document is still pending and the profile is not already verified.
 */
export function profileStatusAfterKycDecision(input: {
  currentStatus: string;
  decision: "approve" | "reject";
  hasOtherPendingDocuments: boolean;
}): KycStatusValue {
  if (input.decision === "approve") return "verified";
  if (input.currentStatus === "verified") return "verified";
  return input.hasOtherPendingDocuments ? "pending" : "rejected";
}

export function kycLevelForStatus(status: string): KycLevel {
  return status === "verified" ? "basic" : "none";
}

// ---------------------------------------------------------------------------
// Contacts: blocked-marker encoding + identifier classification
// ---------------------------------------------------------------------------

/**
 * The frozen `contacts` table has no blocked/status column (Wave 0), so a
 * blocked contact is encoded with this reserved label prefix. Normal contact
 * labels may never use the `trustpay:` prefix. Integrator note: replace with
 * a real column if A01 unfreezes the schema; the service is the only writer.
 */
export const BLOCKED_CONTACT_LABEL = "trustpay:blocked";
export const RESERVED_CONTACT_LABEL_PREFIX = "trustpay:";

export function isReservedContactLabel(label: string): boolean {
  return label.startsWith(RESERVED_CONTACT_LABEL_PREFIX);
}

export function isBlockedContactLabel(label: string): boolean {
  return label === BLOCKED_CONTACT_LABEL;
}

export type ContactIdentifierKind = "username" | "email" | "phone";

export interface ClassifiedContactIdentifier {
  kind: ContactIdentifierKind;
  value: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9][0-9\s().-]{5,19}$/;

/**
 * Classifies a free-form contact identifier. `@alice` and bare `alice` are
 * usernames, `alice@example.test` is an email, and digit-led input is a
 * phone number (normalized by stripping separators).
 */
export function classifyContactIdentifier(raw: string): ClassifiedContactIdentifier {
  const identifier = raw.trim();
  if (identifier.startsWith("@")) {
    return { kind: "username", value: normalizeUsername(identifier) };
  }
  if (EMAIL_PATTERN.test(identifier)) {
    return { kind: "email", value: identifier.toLowerCase() };
  }
  if (PHONE_PATTERN.test(identifier) && (identifier.match(/[0-9]/g) ?? []).length >= 6) {
    return { kind: "phone", value: identifier.replace(/[\s().-]/g, "") };
  }
  return { kind: "username", value: normalizeUsername(identifier) };
}

export function clampPageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return 20;
  return Math.min(Math.max(Math.trunc(limit), 1), 100);
}

export function parsePageOffset(cursor: string | undefined): number {
  if (!cursor) return 0;
  const parsed = Number.parseInt(cursor, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}
