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
//   - warnings never fail the payload: gallery scans and merchant-name
//     mismatch. A static code is emitted as the `RC_QR_STATIC_CODE` reason only,
//     because `QrRejectCode` has no static member.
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
  | "amount_mismatch"
  | "amount_missing"
  | "url_scheme"
  | "gallery_scan"
  | "merchant_name_mismatch";

export interface MerchantRegistryEntry {
  merchantId: string;
  displayName: string;
  status: "verified" | "unknown" | "suspended";
  trusted: boolean;
  firstSeenAt?: Date | string | null;
}

export interface QrValidationInput {
  payload: string;
  expectedAmountDzd?: number;
  expectedMerchantName?: string;
  registry: readonly MerchantRegistryEntry[];
  source?: "camera" | "gallery" | "url";
}

export interface QrValidationResult {
  ok: boolean;
  kind: QrPayloadKind;
  hardRejects: QrRejectCode[];
  warnings: QrRejectCode[];
  displayMerchantName: string | null;
  boundAmountDzd: number | null;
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
  if (parsed.kind !== "url" && !parsed.crcValid) {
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

  if (parsed.kind === "url" || input.source === "url") {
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

  if (parsed.kind === "collect") {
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

  if (parsed.kind !== "payment") {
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

  if (parsed.kind === "payment") {
    const entry =
      parsed.merchantId === null
        ? undefined
        : input.registry.find((candidate) => candidate.merchantId === parsed.merchantId);

    if (entry === undefined) {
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
    } else if (entry.status === "suspended") {
      reject(
        "suspended_merchant",
        qrReason(
          "RC_QR_SUSPENDED_MERCHANT",
          "Suspended merchant",
          `Merchant reference ${merchantReference(entry.merchantId)} (${sanitizeText(entry.displayName)}) is suspended.`,
          "rule",
        ),
      );
    } else if (entry.status === "unknown") {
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
      displayMerchantName = sanitizeText(entry.displayName);
    }

    if (input.expectedAmountDzd !== undefined) {
      if (parsed.amountDzd === null) {
        reject(
          "amount_missing",
          qrReason(
            "RC_QR_AMOUNT_MISSING",
            "Amount missing",
            `The payment expects ${formatAmount(input.expectedAmountDzd)} DZD but the QR code binds no DZD amount.`,
            "rule",
          ),
        );
      } else if (!sameAmount(parsed.amountDzd, input.expectedAmountDzd)) {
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
      input.expectedMerchantName !== undefined &&
      normalizeName(input.expectedMerchantName) !== normalizeName(parsed.merchantName ?? "")
    ) {
      warn(
        "merchant_name_mismatch",
        qrReason(
          "RC_QR_MERCHANT_NAME_MISMATCH",
          "Merchant name mismatch",
          `Expected merchant "${sanitizeText(input.expectedMerchantName)}" but the QR code says "${sanitizeText(parsed.merchantName ?? "(none)")}".`,
          "signal",
        ),
      );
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

  if (input.source === "gallery") {
    warn(
      "gallery_scan",
      qrReason(
        "RC_QR_GALLERY_SCAN",
        "Gallery scan",
        "The code came from the photo gallery rather than the live camera; screenshots can be replayed or edited.",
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
    isDynamic: parsed.pointOfInitiation === "dynamic",
    reasonCodes: dedupeReasonCodes(reasons),
  };
}
