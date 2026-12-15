// QR payload integrity and merchant verification for merchant-presented (MPM)
// EMVCo codes.
//
// Parsing rules:
//   - Never throws. A malformed TLV stream stops at the first bad field, keeps
//     what was read before it and reports `crcValid: false` (the payload cannot
//     be trusted), so the validator rejects it as `crc_invalid`.
//   - CRC is CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection,
//     xorout 0x0000) over the payload up to and including "6304", uppercase hex.
//     It is computed over the UTF-8 bytes of the payload. Tag 63 must appear
//     exactly once and be the last field; duplicate tags also invalidate it.
//   - Lengths are EMVCo character counts, so astral characters (e.g. an emoji)
//     count once instead of twice as UTF-16 code units; merchant account
//     templates (tags 26-51) are parsed with the same TLV reader, and sub-tag
//     00 is the globally unique identifier (GUI).
//   - `amountDzd` is only populated when the currency is DZD (tag 53 absent or
//     "012"); an amount in another currency is not silently relabelled.
//     A present non-DZD currency is a hard reject (`unsupported_currency`):
//     TrustPay QR payments settle in DZD, so USD/EUR codes are refused instead
//     of being reinterpreted as DZD.
//   - `merchantId` is the first merchant-account identifier (sub-tag 01, then
//     02, then 03) across the templates, falling back to the GUI.
//
// `kind` heuristics:
//   - "url": the trimmed payload is a URL / URL-scheme string and carries no
//     merchant account info. A merchant name that merely contains "://" cannot
//     turn a payment code into a URL.
//   - "collect": request-to-collect shape, i.e. a merchant account template
//     sub-tag "05" whose value is "collect" (case-insensitive; TrustPay request
//     convention) or a negative amount (a request for money, not a charge).
//     A collect request that only omits the amount is indistinguishable from a
//     static payment code, so it is treated as payment.
//   - "payment": at least one merchant account info template (26-51).
//   - "unknown": anything else.
//
// `validateQrPayload` models a customer paying a merchant, so:
//   - a collect payload is `collect_disguised_as_payment` (and the generic
//     `non_payment_payload`), a URL payload is `url_scheme`;
//   - CRC is not checked for URL payloads (they carry no EMVCo CRC);
//   - merchant and amount binding only run for payment-shaped payloads;
//   - `expectedAmountDzd`, when supplied, must be finite and non-negative for
//     every payload kind;
//   - merchant identifiers are never copied into reason details; they are
//     referenced by their SHA-256 hex digest;
//   - `expectedMerchantId` pins the payload to the merchant of the server-side
//     payment request: a payload that resolves to another merchant is a
//     `merchant_mismatch` hard reject;
//   - a merchant-name mismatch is a hard reject by default (the sticker-swap
//     shape). The customer can only continue by explicitly confirming the
//     printed name (`merchantNameConfirmed: true`), which downgrades it to a
//     warning;
//   - gallery scans stay warnings. A static code is emitted as the
//     `RC_QR_STATIC_CODE` reason only, because `QrRejectCode` has no static
//     member.
//
// Source evidence: `source` is declared by the caller (the client), so it is
// untrusted evidence, not a detection. This module cannot see a camera, and
// "camera" is never verified. Gallery and URL sources are therefore always
// treated as less trustworthy: gallery scans warn (`RC_QR_GALLERY_SCAN`) and
// URL content is a hard reject (`RC_QR_URL_SCHEME`).
//
// Merchant reputation warnings: a registry entry whose `firstSeenAt` is recent
// (< NEW_MERCHANT_DAYS) raises `RC_QR_NEW_MERCHANT`, and a merchant with
// reported disputes/complaints (`reportedActivityCount > 0`) raises
// `RC_QR_REPORTED_ACTIVITY`. Both are warnings: they are shown on the pay
// screen and never raise the decision by themselves. The registry caller owns
// those counts (merchant row created-at, open disputes/complaints).
//
// Defense profile: `defenseProfile` can disable individual controls for the
// adversarial library and the lab (defense-off comparison runs). It is a
// simulation switch only: production callers must never accept it from an
// untrusted client, and no transport schema exposes it.
//
// Pure module: no `server-only`, DB or network imports. `node:crypto` is used
// only for one-way identifier hashing.

import { createHash } from "node:crypto";

import { dedupeReasonCodes, type FraudReasonCode, type FraudReasonSource } from "../fraud/policy";

export type QrPayloadKind = "payment" | "collect" | "url" | "unknown";

export interface ParsedQrPayload {
  raw: string;
  kind: QrPayloadKind;
  payloadFormatIndicator: string | null;
  pointOfInitiation: "static" | "dynamic" | null;
  merchantAccountInfo: Record<string, string>;
  merchantId: string | null;
  merchantName: string | null;
  merchantCity: string | null;
  mcc: string | null;
  currency: string | null;
  amountDzd: number | null;
  countryCode: string | null;
  crc: string | null;
  crcValid: boolean;
}

export type QrRejectCode =
  | "crc_invalid"
  | "non_payment_payload"
  | "collect_disguised_as_payment"
  | "unknown_merchant"
  | "suspended_merchant"
  | "merchant_mismatch"
  | "amount_mismatch"
  | "amount_missing"
  | "unsupported_currency"
  | "url_scheme"
  | "gallery_scan"
  | "merchant_name_mismatch"
  | "new_merchant"
  | "reported_activity";

export interface MerchantRegistryEntry {
  merchantId: string;
  /**
   * Canonical platform merchant id when `merchantId` is an alias carried by
   * the QR (slug or acquirer reference). Defaults to `merchantId`.
   */
  canonicalMerchantId?: string;
  displayName: string;
  status: "verified" | "unknown" | "suspended";
  trusted: boolean;
  /** When this merchant was first seen; a recent date is a new-merchant warning. */
  firstSeenAt?: Date | string | null;
  /** Open disputes/complaints against this merchant (> 0 raises a warning). */
  reportedActivityCount?: number;
}

/**
 * One named control that the adversarial library / lab can switch off to show
 * an undefended attack succeeding. Never expose this to a client.
 */
export type QrDefense =
  | "crc_integrity"
  | "currency"
  | "url_scheme"
  | "collect_shape"
  | "payment_shape"
  | "merchant_registry"
  | "merchant_status"
  | "merchant_binding"
  | "amount_binding"
  | "amount_required"
  | "merchant_name"
  | "source_warnings"
  | "merchant_reputation_warnings";

export interface QrDefenseProfile {
  /** Controls disabled for this run (simulation only). */
  disabled?: readonly QrDefense[];
}

export interface QrValidationInput {
  payload: string;
  expectedAmountDzd?: number;
  expectedMerchantName?: string;
  /** Canonical merchant id of the server-side payment request. */
  expectedMerchantId?: string;
  /** The customer explicitly confirmed a printed-name mismatch. */
  merchantNameConfirmed?: boolean;
  registry: readonly MerchantRegistryEntry[];
  /**
   * Self-declared by the caller. It is evidence, not detection: the validator
   * cannot tell a real camera from a client that claims one.
   */
  source?: "camera" | "gallery" | "url";
  /** Evaluation time for reputation warnings (defaults to now). */
  now?: Date | string;
  /** Simulation-only control switches (adversarial library / lab). */
  defenseProfile?: QrDefenseProfile;
}

export interface QrValidationResult {
  ok: boolean;
  kind: QrPayloadKind;
  hardRejects: QrRejectCode[];
  warnings: QrRejectCode[];
  displayMerchantName: string | null;
  boundAmountDzd: number | null;
  /** Currency code from tag 53, or null when the payload does not state one. */
  currency: string | null;
  isDynamic: boolean;
  reasonCodes: FraudReasonCode[];
}

export interface MerchantAccountTemplate {
  /** Globally unique identifier (sub-tag 00), when present. */
  gui: string | null;
  /** Every sub-tag of the template, keyed by its 2-digit tag. */
  fields: Record<string, string>;
}

interface TlvField {
  tag: string;
  value: string;
  valueStart: number;
  valueEnd: number;
}

interface TlvRead {
  fields: TlvField[];
  malformed: boolean;
}

const CRC_POLYNOMIAL = 0x1021;
const CRC_INITIAL = 0xffff;
const DZD_CURRENCY_CODE = "012";
/** A merchant first seen less than this many days ago is still "new". */
export const NEW_MERCHANT_DAYS = 30;
const DAY_MS = 86_400_000;
const MERCHANT_ACCOUNT_TAGS = { min: 26, max: 51 };
const MERCHANT_ID_SUB_TAGS = ["01", "02", "03"] as const;
const COLLECT_MARKER_SUB_TAG = "05";
const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;
const AMOUNT_PATTERN = /^-?\d+(?:\.\d+)?$/;
const CRC_PATTERN = /^[0-9a-f]{4}$/i;

/** Reads a TLV stream (2-digit tag, 2-digit length, value). */
function readTlv(input: string): TlvRead {
  const fields: TlvField[] = [];
  // EMVCo lengths count characters, so iterate code points: an astral
  // character (e.g. an emoji) is one character, not two UTF-16 code units.
  // `valueStart`/`valueEnd` stay UTF-16 offsets because CRC slicing uses them.
  const chars = Array.from(input);
  let offset = 0;
  let utf16Offset = 0;
  while (offset < chars.length) {
    if (chars.length - offset < 4) return { fields, malformed: true };
    const tag = chars.slice(offset, offset + 2).join("");
    const lengthText = chars.slice(offset + 2, offset + 4).join("");
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lengthText)) {
      return { fields, malformed: true };
    }
    const valueStart = offset + 4;
    const valueEnd = valueStart + Number(lengthText);
    if (valueEnd > chars.length) return { fields, malformed: true };
    const value = chars.slice(valueStart, valueEnd).join("");
    const valueStartUtf16 = utf16Offset + chars.slice(offset, valueStart).join("").length;
    const valueEndUtf16 = valueStartUtf16 + value.length;
    fields.push({ tag, value, valueStart: valueStartUtf16, valueEnd: valueEndUtf16 });
    utf16Offset += chars.slice(offset, valueEnd).join("").length;
    offset = valueEnd;
  }
  return { fields, malformed: false };
}

/** CRC-16/CCITT-FALSE as 4 uppercase hex digits (EMVCo tag 63). */
export function crc16CcittFalse(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let crc = CRC_INITIAL;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ CRC_POLYNOMIAL) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * True when the payload looks like a URL rather than an EMVCo TLV stream.
 * A payload carrying merchant account info (tags 26-51) is an EMVCo payment
 * code even when a text field such as the merchant name contains "://".
 */
export function isUrlPayload(raw: string): boolean {
  const trimmed = raw.trim();
  if (!URL_SCHEME_PATTERN.test(trimmed) && !trimmed.includes("://")) return false;
  const { fields } = readTlv(trimmed);
  return !fields.some((field) => {
    const tag = Number(field.tag);
    return tag >= MERCHANT_ACCOUNT_TAGS.min && tag <= MERCHANT_ACCOUNT_TAGS.max;
  });
}

/**
 * Parses one merchant account template value (e.g. tag 26) into its sub-tags.
 * Sub-tag 00 is reported separately as the GUI.
 */
export function parseMerchantAccountTemplate(value: string): MerchantAccountTemplate {
  const { fields } = readTlv(value);
  const subTags: Record<string, string> = {};
  for (const field of fields) {
    if (subTags[field.tag] === undefined) subTags[field.tag] = field.value;
  }
  return { gui: subTags["00"] ?? null, fields: subTags };
}

function resolveMerchantId(templates: readonly MerchantAccountTemplate[]): string | null {
  let guiFallback: string | null = null;
  for (const template of templates) {
    for (const tag of MERCHANT_ID_SUB_TAGS) {
      const value = template.fields[tag]?.trim();
      if (value) return value;
    }
    guiFallback ??= template.gui?.trim() || null;
  }
  return guiFallback;
}

function parseAmountDzd(value: string | undefined, currency: string | null): number | null {
  if (value === undefined) return null;
  const text = value.trim();
  if (!AMOUNT_PATTERN.test(text)) return null;
  const amount = Number(text);
  if (!Number.isFinite(amount)) return null;
  if (currency !== null && currency !== DZD_CURRENCY_CODE) return null;
  return amount;
}

function parsePointOfInitiation(value: string | undefined): "static" | "dynamic" | null {
  if (value === "11") return "static";
  if (value === "12") return "dynamic";
  return null;
}

function isCollectRequest(
  merchantAccountInfo: Record<string, string>,
  amountDzd: number | null,
): boolean {
  if (amountDzd !== null && amountDzd < 0) return true;
  for (const value of Object.values(merchantAccountInfo)) {
    const template = parseMerchantAccountTemplate(value);
    const marker = template.fields[COLLECT_MARKER_SUB_TAG];
    if (marker !== undefined && marker.toLowerCase() === "collect") return true;
  }
  return false;
}

export function parseEmvCoPayload(raw: string): ParsedQrPayload {
  const payload = raw.trim();
  const tlv = readTlv(payload);
  const values: Record<string, string> = {};
  let duplicateTag = false;
  for (const field of tlv.fields) {
    if (values[field.tag] !== undefined) {
      duplicateTag = true;
      continue;
    }
    values[field.tag] = field.value;
  }

  const crcFields = tlv.fields.filter((field) => field.tag === "63");
  const crcField = crcFields.length === 1 ? crcFields[0] : null;

  const merchantAccountInfo: Record<string, string> = {};
  for (const field of tlv.fields) {
    const numericTag = Number(field.tag);
    if (
      numericTag >= MERCHANT_ACCOUNT_TAGS.min &&
      numericTag <= MERCHANT_ACCOUNT_TAGS.max &&
      merchantAccountInfo[field.tag] === undefined
    ) {
      merchantAccountInfo[field.tag] = field.value;
    }
  }

  const templates = Object.values(merchantAccountInfo).map(parseMerchantAccountTemplate);
  const currency = values["53"] ?? null;
  const amountDzd = parseAmountDzd(values["54"], currency);
  const crc = values["63"] ?? null;

  let crcValid = false;
  if (
    !tlv.malformed &&
    !duplicateTag &&
    crcField !== null &&
    crcField.valueEnd === payload.length &&
    CRC_PATTERN.test(crcField.value)
  ) {
    crcValid =
      crc16CcittFalse(payload.slice(0, crcField.valueStart)) === crcField.value.toUpperCase();
  }

  const hasMerchantAccount = Object.keys(merchantAccountInfo).length > 0;
  let kind: QrPayloadKind;
  if (!hasMerchantAccount && isUrlPayload(payload)) {
    kind = "url";
  } else if (isCollectRequest(merchantAccountInfo, amountDzd)) {
    kind = "collect";
  } else if (hasMerchantAccount) {
    kind = "payment";
  } else {
    kind = "unknown";
  }

  return {
    raw,
    kind,
    payloadFormatIndicator: values["00"] ?? null,
    pointOfInitiation: parsePointOfInitiation(values["01"]),
    merchantAccountInfo,
    merchantId: resolveMerchantId(templates),
    merchantName: values["59"] ?? null,
    merchantCity: values["60"] ?? null,
    mcc: values["52"] ?? null,
    currency,
    amountDzd,
    countryCode: values["58"] ?? null,
    crc,
    crcValid,
  };
}

function qrReason(
  code: string,
  label: string,
  detail: string,
  source: FraudReasonSource,
): FraudReasonCode {
  return { code, label, detail, source };
}

function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** One-way reference for a merchant identifier in customer-visible details. */
function merchantReference(merchantId: string): string {
  return createHash("sha256").update(merchantId).digest("hex");
}

/**
 * Strip control characters and bidi overrides from free text before it is
 * persisted or shown: a merchant name must not be able to spoof the analyst's
 * log line or reverse its rendering.
 */
function sanitizeText(value: string): string {
  return value
    .replace(
      // oxlint-disable-next-line no-control-regex -- stripping control/bidi characters is the point
      /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Exact cent comparison, so 1500 and 1500.00 are the same amount. */
function sameAmount(a: number, b: number): boolean {
  return Math.round(a * 100) === Math.round(b * 100);
}

export function validateQrPayload(input: QrValidationInput): QrValidationResult {
  if (input.expectedAmountDzd !== undefined) {
    if (!Number.isFinite(input.expectedAmountDzd)) {
      throw new Error("expectedAmountDzd must be a finite number");
    }
    if (input.expectedAmountDzd < 0) {
      throw new Error("expectedAmountDzd must be greater than or equal to 0");
    }
  }

  const parsed = parseEmvCoPayload(input.payload);
  const disabled = new Set(input.defenseProfile?.disabled ?? []);
  const enabled = (defense: QrDefense): boolean => !disabled.has(defense);
  // Defense-off runs (adversarial library / lab only) treat a collect payload
  // as an ordinary payment, which is exactly the attack: the collect shape is
  // the only thing that distinguishes them.
  const effectiveKind: QrPayloadKind =
    parsed.kind === "collect" &&
    !enabled("collect_shape") &&
    Object.keys(parsed.merchantAccountInfo).length > 0
      ? "payment"
      : parsed.kind;
  const supportedCurrency = parsed.currency === null || parsed.currency === DZD_CURRENCY_CODE;
  const hardRejects: QrRejectCode[] = [];
  const warnings: QrRejectCode[] = [];
  const reasons: FraudReasonCode[] = [];

  const reject = (code: QrRejectCode, reason: FraudReasonCode): void => {
    if (!hardRejects.includes(code)) hardRejects.push(code);
    reasons.push(reason);
  };
  const warn = (code: QrRejectCode, reason: FraudReasonCode): void => {
    if (!warnings.includes(code)) warnings.push(code);
    reasons.push(reason);
  };

  // Integrity. URL payloads have no EMVCo CRC to check.
  if (enabled("crc_integrity") && parsed.kind !== "url" && !parsed.crcValid) {
    reject(
      "crc_invalid",
      qrReason(
        "RC_QR_TAMPERED",
        "Tampered QR payload",
        parsed.crc === null
          ? "The payload has no valid EMVCo CRC (tag 63) or is not a well-formed TLV stream."
          : `CRC ${parsed.crc} does not match the payload contents.`,
        "rule",
      ),
    );
  }

  // TrustPay QR payments settle in DZD. A payload stating another currency is
  // refused explicitly instead of having its amount relabelled as DZD.
  if (!supportedCurrency && enabled("currency")) {
    reject(
      "unsupported_currency",
      qrReason(
        "RC_QR_UNSUPPORTED_CURRENCY",
        "Unsupported currency",
        `The QR code states currency ${parsed.currency}; TrustPay QR payments settle in DZD (012).`,
        "rule",
      ),
    );
  }

  if (enabled("url_scheme") && (parsed.kind === "url" || input.source === "url")) {
    reject(
      "url_scheme",
      qrReason(
        "RC_QR_URL_SCHEME",
        "URL QR code",
        "The scanned content is a URL / URL scheme, not an EMVCo payment payload; a link can be swapped or point anywhere.",
        "rule",
      ),
    );
  }

  if (parsed.kind === "collect" && enabled("collect_shape")) {
    reject(
      "collect_disguised_as_payment",
      qrReason(
        "RC_QR_COLLECT_REQUEST",
        "Collect request",
        "The code is a request to collect money from the customer, not a merchant payment code.",
        "rule",
      ),
    );
  }

  if (effectiveKind !== "payment" && enabled("payment_shape")) {
    reject(
      "non_payment_payload",
      qrReason(
        "RC_QR_NON_PAYMENT",
        "Not a payment QR code",
        `The payload is not a merchant-presented payment code (kind: ${parsed.kind}).`,
        "rule",
      ),
    );
  }

  let displayMerchantName: string | null = null;

  if (effectiveKind === "payment") {
    const entry =
      parsed.merchantId === null
        ? undefined
        : input.registry.find((candidate) => candidate.merchantId === parsed.merchantId);

    if (entry === undefined) {
      if (enabled("merchant_registry")) {
        reject(
          "unknown_merchant",
          qrReason(
            "RC_QR_UNKNOWN_MERCHANT",
            "Unknown merchant",
            parsed.merchantId === null
              ? "The QR code carries no merchant identifier."
              : `Merchant reference ${merchantReference(parsed.merchantId)} is not in the merchant registry.`,
            "rule",
          ),
        );
      }
    } else if (entry.status === "suspended" && enabled("merchant_status")) {
      reject(
        "suspended_merchant",
        qrReason(
          "RC_QR_SUSPENDED_MERCHANT",
          "Suspended merchant",
          `Merchant reference ${merchantReference(entry.merchantId)} (${sanitizeText(entry.displayName)}) is suspended.`,
          "rule",
        ),
      );
    } else if (entry.status === "unknown" && enabled("merchant_status")) {
      reject(
        "unknown_merchant",
        qrReason(
          "RC_QR_UNKNOWN_MERCHANT",
          "Unknown merchant",
          `Merchant reference ${merchantReference(entry.merchantId)} has not been verified yet.`,
          "rule",
        ),
      );
    } else {
      const canonicalMerchantId = entry.canonicalMerchantId ?? entry.merchantId;
      if (
        input.expectedMerchantId !== undefined &&
        canonicalMerchantId !== input.expectedMerchantId &&
        enabled("merchant_binding")
      ) {
        // The code belongs to a different (even verified) merchant than the
        // server-side payment request: a swapped sticker or a forged code.
        reject(
          "merchant_mismatch",
          qrReason(
            "RC_QR_MERCHANT_MISMATCH",
            "Merchant does not match",
            `The QR code resolves to merchant ${merchantReference(canonicalMerchantId)}, not the merchant of this payment request.`,
            "rule",
          ),
        );
      } else {
        displayMerchantName = sanitizeText(entry.displayName);
      }

      // Reputation warnings are advisory: a young merchant account and open
      // reports/complaints are shown next to the verified name, they never
      // raise the decision by themselves.
      if (enabled("merchant_reputation_warnings")) {
        const nowMs = input.now === undefined ? Date.now() : new Date(input.now).getTime();
        const firstSeenMs =
          entry.firstSeenAt === undefined || entry.firstSeenAt === null
            ? Number.NaN
            : new Date(entry.firstSeenAt).getTime();
        if (Number.isFinite(nowMs) && Number.isFinite(firstSeenMs)) {
          const ageDays = (nowMs - firstSeenMs) / DAY_MS;
          if (ageDays < NEW_MERCHANT_DAYS) {
            warn(
              "new_merchant",
              qrReason(
                "RC_QR_NEW_MERCHANT",
                "New merchant",
                `Merchant reference ${merchantReference(entry.merchantId)} was first seen ${
                  ageDays < 0 ? "in the future" : `${Math.floor(ageDays)} day(s) ago`
                }; pay only if you know this merchant.`,
                "signal",
              ),
            );
          }
        }
        const reported = entry.reportedActivityCount ?? 0;
        if (Number.isFinite(reported) && reported > 0) {
          warn(
            "reported_activity",
            qrReason(
              "RC_QR_REPORTED_ACTIVITY",
              "Reported merchant",
              `${Math.trunc(reported)} dispute(s)/complaint(s) are recorded against merchant reference ${merchantReference(entry.merchantId)}; check before paying.`,
              "signal",
            ),
          );
        }
      }
    }

    // Amount binding only makes sense when the payload currency is DZD; an
    // unsupported currency already has its own hard reject.
    if (input.expectedAmountDzd !== undefined && supportedCurrency) {
      if (parsed.amountDzd === null) {
        if (enabled("amount_required")) {
          reject(
            "amount_missing",
            qrReason(
              "RC_QR_AMOUNT_MISSING",
              "Amount missing",
              `The payment expects ${formatAmount(input.expectedAmountDzd)} DZD but the QR code binds no DZD amount.`,
              "rule",
            ),
          );
        }
      } else if (
        !sameAmount(parsed.amountDzd, input.expectedAmountDzd) &&
        enabled("amount_binding")
      ) {
        reject(
          "amount_mismatch",
          qrReason(
            "RC_QR_AMOUNT_MISMATCH",
            "Amount mismatch",
            `The QR code binds ${formatAmount(parsed.amountDzd)} DZD but ${formatAmount(input.expectedAmountDzd)} DZD is expected.`,
            "rule",
          ),
        );
      }
    }

    if (
      enabled("merchant_name") &&
      input.expectedMerchantName !== undefined &&
      normalizeName(input.expectedMerchantName) !== normalizeName(parsed.merchantName ?? "")
    ) {
      const mismatchReason = qrReason(
        "RC_QR_MERCHANT_NAME_MISMATCH",
        "Merchant name mismatch",
        `Expected merchant "${sanitizeText(input.expectedMerchantName)}" but the QR code says "${sanitizeText(parsed.merchantName ?? "(none)")}".`,
        input.merchantNameConfirmed === true ? "signal" : "rule",
      );
      // Sticker swap: the printed name and the payload disagree. Continue only
      // when the customer explicitly confirmed the mismatch.
      if (input.merchantNameConfirmed === true) {
        warn("merchant_name_mismatch", mismatchReason);
      } else {
        reject("merchant_name_mismatch", mismatchReason);
      }
    }

    if (parsed.pointOfInitiation !== "dynamic") {
      reasons.push(
        qrReason(
          "RC_QR_STATIC_CODE",
          "Static QR code",
          "Static (reusable) merchant code: the amount is not bound by the QR content.",
          "signal",
        ),
      );
    }
  }

  if (input.source === "gallery" && enabled("source_warnings")) {
    warn(
      "gallery_scan",
      qrReason(
        "RC_QR_GALLERY_SCAN",
        "Gallery scan",
        "The code came from an image (self-declared source), not a verified live camera; images can be replayed or edited.",
        "signal",
      ),
    );
  }

  return {
    ok: hardRejects.length === 0,
    kind: parsed.kind,
    hardRejects,
    warnings,
    displayMerchantName,
    boundAmountDzd: parsed.amountDzd,
    currency: parsed.currency,
    isDynamic: parsed.pointOfInitiation === "dynamic",
    reasonCodes: dedupeReasonCodes(reasons),
  };
}
