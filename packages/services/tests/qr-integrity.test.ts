import { describe, expect, it } from "bun:test";
import {
  crc16CcittFalse,
  isUrlPayload,
  parseEmvCoPayload,
  parseMerchantAccountTemplate,
  validateQrPayload,
  type MerchantRegistryEntry,
  type QrValidationResult,
} from "../src/risk/qr/qr-integrity";

// Payloads generated once with a TLV builder; the CRC values are baked in so the
// tests do not recompute them with the code under test. CRC-16/CCITT-FALSE is
// pinned independently by the "123456789" -> 29B1 check vector below.
const DYNAMIC_PAYMENT =
  "00020101021226290015dz.com.trustpay0106M-000152045411530301254071500.005802DZ5910Cafe Alger6005Alger6304A5C3";
const STATIC_PAYMENT_WITH_AMOUNT =
  "00020101021126290015dz.com.trustpay0106M-00015204541153030125406800.005802DZ5910Cafe Alger6005Alger63041158";
const STATIC_PAYMENT_NO_AMOUNT =
  "00020101021126290015dz.com.trustpay0106M-00015204541153030125802DZ5910Cafe Alger6005Alger6304A7D7";
const COLLECT_REQUEST =
  "00020101021226400015dz.com.trustpay0106M-00010507collect5204541153030125802DZ5910Cafe Alger6005Alger6304A740";
const TAMPERED_PAYMENT = DYNAMIC_PAYMENT.replace("1500.00", "1501.00");
const TRUNCATED_PAYLOAD = "00020101021226290015dz.com.trustpay0106M-00015910Ca";
const URL_PAYLOAD = "https://evil.example/pay?to=M-0001";
// Merchant name "Cafe 😀 Alger": 12 characters but 13 UTF-16 code units.
const EMOJI_MERCHANT_NAME =
  "00020101021226290015dz.com.trustpay0106M-000152045411530301254071500.005802DZ5912Cafe 😀 Alger6005Alger6304DE8D";
const MERCHANT_NAME_WITH_SCHEME =
  "00020101021226290015dz.com.trustpay0106M-000152045411530301254071500.005802DZ5912Cafe://Alger6005Alger63044D47";
const APPENDED_AFTER_CRC = `${DYNAMIC_PAYMENT}5406999.99`;
const DUPLICATE_CRC = `${DYNAMIC_PAYMENT}6304A5C3`;
const MERCHANT_ID_HASH = "2a0bc454e4a3f32d467d4866108ead1a94d076dd01e4d63f110cc26add9605c4";

/** Rewrites tag 53 (currency) on a signed payload and re-signs tag 63. */
function withCurrency(payload: string, currency: string): string {
  const withoutCrc = payload.slice(0, payload.lastIndexOf("6304"));
  const rewritten = withoutCrc.replace(/5303\d{3}/, `5303${currency}`);
  const signed = `${rewritten}6304`;
  return `${signed}${crc16CcittFalse(signed)}`;
}

const USD_PAYMENT = withCurrency(DYNAMIC_PAYMENT, "840");

const VERIFIED_MERCHANT: MerchantRegistryEntry = {
  merchantId: "M-0001",
  displayName: "Cafe Alger SARL",
  status: "verified",
  trusted: true,
};
const REGISTRY: readonly MerchantRegistryEntry[] = [VERIFIED_MERCHANT];

function reasonCodes(result: QrValidationResult): string[] {
  return result.reasonCodes.map((reason) => reason.code);
}

describe("EMVCo parsing", () => {
  it("matches the CRC-16/CCITT-FALSE check vector", () => {
    expect(crc16CcittFalse("123456789")).toBe("29B1");
  });

  it("parses nested merchant account info and detects the GUI sub-tag", () => {
    const parsed = parseEmvCoPayload(DYNAMIC_PAYMENT);
    const template = parseMerchantAccountTemplate(parsed.merchantAccountInfo["26"] ?? "");

    expect(parsed.kind).toBe("payment");
    expect(parsed.crcValid).toBe(true);
    expect(parsed.payloadFormatIndicator).toBe("01");
    expect(parsed.pointOfInitiation).toBe("dynamic");
    expect(parsed.merchantId).toBe("M-0001");
    expect(parsed.merchantName).toBe("Cafe Alger");
    expect(parsed.merchantCity).toBe("Alger");
    expect(parsed.mcc).toBe("5411");
    expect(parsed.currency).toBe("012");
    expect(parsed.amountDzd).toBe(1500);
    expect(parsed.countryCode).toBe("DZ");
    expect(parsed.crc).toBe("A5C3");
    expect(template.gui).toBe("dz.com.trustpay");
    expect(template.fields["01"]).toBe("M-0001");
  });

  it("keeps the fields read before a truncated TLV field and marks the CRC invalid", () => {
    const parsed = parseEmvCoPayload(TRUNCATED_PAYLOAD);

    expect(parsed.merchantId).toBe("M-0001");
    expect(parsed.merchantName).toBeNull();
    expect(parsed.crc).toBeNull();
    expect(parsed.crcValid).toBe(false);
  });

  it("counts TLV lengths in characters so an emoji does not shift later fields", () => {
    const parsed = parseEmvCoPayload(EMOJI_MERCHANT_NAME);

    expect(parsed.merchantName).toBe("Cafe 😀 Alger");
    expect(parsed.merchantCity).toBe("Alger");
    expect(parsed.amountDzd).toBe(1500);
    expect(parsed.crcValid).toBe(true);
  });

  it("rejects a CRC that is followed by another field or appears twice", () => {
    const appended = parseEmvCoPayload(APPENDED_AFTER_CRC);
    expect(appended.crcValid).toBe(false);
    expect(
      validateQrPayload({ payload: APPENDED_AFTER_CRC, registry: REGISTRY }).hardRejects,
    ).toContain("crc_invalid");

    const duplicated = parseEmvCoPayload(DUPLICATE_CRC);
    expect(duplicated.crcValid).toBe(false);
  });

  it("does not classify a payment payload as a URL when the merchant name contains ://", () => {
    expect(isUrlPayload(URL_PAYLOAD)).toBe(true);
    expect(isUrlPayload(MERCHANT_NAME_WITH_SCHEME)).toBe(false);

    const parsed = parseEmvCoPayload(MERCHANT_NAME_WITH_SCHEME);
    expect(parsed.kind).toBe("payment");
    expect(parsed.merchantName).toBe("Cafe://Alger");
    expect(parsed.crcValid).toBe(true);

    const result = validateQrPayload({ payload: MERCHANT_NAME_WITH_SCHEME, registry: REGISTRY });
    expect(result.hardRejects).not.toContain("url_scheme");
  });
});

describe("QR payment validation", () => {
  it("accepts a dynamic merchant payment with a matching amount", () => {
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      expectedAmountDzd: 1500,
      expectedMerchantName: "Cafe Alger",
      registry: REGISTRY,
      source: "camera",
    });

    expect(result.ok).toBe(true);
    expect(result.kind).toBe("payment");
    expect(result.hardRejects).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.isDynamic).toBe(true);
    expect(result.displayMerchantName).toBe("Cafe Alger SARL");
    expect(result.boundAmountDzd).toBe(1500);
  });

  it("accepts a static payment with a matching amount and flags the static code", () => {
    const result = validateQrPayload({
      payload: STATIC_PAYMENT_WITH_AMOUNT,
      expectedAmountDzd: 800,
      registry: REGISTRY,
    });

    expect(result.ok).toBe(true);
    expect(result.isDynamic).toBe(false);
    expect(result.warnings).toEqual([]);
    expect(reasonCodes(result)).toContain("RC_QR_STATIC_CODE");
    expect(result.reasonCodes.find((reason) => reason.code === "RC_QR_STATIC_CODE")?.source).toBe(
      "signal",
    );
  });

  it("rejects an amount mismatch", () => {
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      expectedAmountDzd: 1200,
      registry: REGISTRY,
    });

    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("amount_mismatch");
    expect(reasonCodes(result)).toContain("RC_QR_AMOUNT_MISMATCH");
    expect(result.boundAmountDzd).toBe(1500);
  });

  it("rejects a missing amount when an amount is expected", () => {
    const result = validateQrPayload({
      payload: STATIC_PAYMENT_NO_AMOUNT,
      expectedAmountDzd: 500,
      registry: REGISTRY,
    });

    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("amount_missing");
    expect(reasonCodes(result)).toContain("RC_QR_AMOUNT_MISSING");
    expect(result.boundAmountDzd).toBeNull();
  });

  it("rejects a merchant that is not in the registry", () => {
    const result = validateQrPayload({ payload: DYNAMIC_PAYMENT, registry: [] });

    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("unknown_merchant");
    expect(reasonCodes(result)).toContain("RC_QR_UNKNOWN_MERCHANT");
    expect(result.displayMerchantName).toBeNull();
  });

  it("rejects a merchant whose registry status is unknown", () => {
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: [{ ...VERIFIED_MERCHANT, status: "unknown" }],
    });

    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("unknown_merchant");
  });

  it("rejects a suspended merchant", () => {
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: [{ ...VERIFIED_MERCHANT, status: "suspended" }],
    });

    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("suspended_merchant");
    expect(reasonCodes(result)).toContain("RC_QR_SUSPENDED_MERCHANT");
    expect(result.displayMerchantName).toBeNull();
  });

  it("sanitizes merchant display names before they are persisted or shown", () => {
    const hostile = {
      ...VERIFIED_MERCHANT,
      displayName: "Evil\u202eMerchant\u061c\u200b\nSUSPENDED",
    };
    const verified = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      expectedAmountDzd: 1500,
      registry: [hostile],
    });
    expect(verified.displayMerchantName).toBe("Evil Merchant SUSPENDED");

    const suspended = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: [{ ...hostile, status: "suspended" }],
    });
    const detail =
      suspended.reasonCodes.find((reason) => reason.code === "RC_QR_SUSPENDED_MERCHANT")?.detail ??
      "";
    expect(detail).not.toContain("\u202e");
    expect(detail).not.toContain("\n");
  });

  it("rejects a payload whose CRC was tampered with", () => {
    const result = validateQrPayload({ payload: TAMPERED_PAYMENT, registry: REGISTRY });

    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("crc_invalid");
    expect(reasonCodes(result)).toContain("RC_QR_TAMPERED");
  });

  it("rejects a collect request disguised as a payment", () => {
    const result = validateQrPayload({
      payload: COLLECT_REQUEST,
      expectedAmountDzd: 500,
      registry: REGISTRY,
    });

    expect(result.kind).toBe("collect");
    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("collect_disguised_as_payment");
    expect(result.hardRejects).toContain("non_payment_payload");
    expect(reasonCodes(result)).toContain("RC_QR_COLLECT_REQUEST");
  });

  it("rejects a URL payload without treating it as a broken EMVCo CRC", () => {
    const result = validateQrPayload({ payload: URL_PAYLOAD, registry: REGISTRY });

    expect(result.kind).toBe("url");
    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("url_scheme");
    expect(result.hardRejects).not.toContain("crc_invalid");
    expect(reasonCodes(result)).toContain("RC_QR_URL_SCHEME");
  });

  it("rejects a payment payload opened from a URL source", () => {
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: REGISTRY,
      source: "url",
    });

    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("url_scheme");
  });

  it("warns on a gallery scan but still accepts the payment", () => {
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: REGISTRY,
      source: "gallery",
    });

    expect(result.ok).toBe(true);
    expect(result.warnings).toContain("gallery_scan");
    expect(result.reasonCodes.find((reason) => reason.code === "RC_QR_GALLERY_SCAN")?.source).toBe(
      "signal",
    );
  });

  it("blocks a merchant-name mismatch (sticker swap) unless the customer confirmed it", () => {
    const blocked = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      expectedMerchantName: "Boulangerie El Baraka",
      registry: REGISTRY,
    });

    expect(blocked.ok).toBe(false);
    expect(blocked.hardRejects).toContain("merchant_name_mismatch");
    expect(reasonCodes(blocked)).toContain("RC_QR_MERCHANT_NAME_MISMATCH");

    const confirmed = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      expectedMerchantName: "Boulangerie El Baraka",
      merchantNameConfirmed: true,
      registry: REGISTRY,
    });
    expect(confirmed.ok).toBe(true);
    expect(confirmed.warnings).toContain("merchant_name_mismatch");
    expect(confirmed.hardRejects).not.toContain("merchant_name_mismatch");
  });

  it("rejects a payload that resolves to another merchant than the payment request", () => {
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      expectedMerchantId: "another-merchant-id",
      registry: REGISTRY,
    });

    expect(result.ok).toBe(false);
    expect(result.hardRejects).toContain("merchant_mismatch");
    expect(reasonCodes(result)).toContain("RC_QR_MERCHANT_MISMATCH");
    expect(result.displayMerchantName).toBeNull();

    const matching = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      expectedMerchantId: "M-0001",
      registry: REGISTRY,
    });
    expect(matching.ok).toBe(true);
    expect(matching.displayMerchantName).toBe("Cafe Alger SARL");
  });

  it("rejects a non-DZD currency explicitly instead of treating it as DZD", () => {
    const parsed = parseEmvCoPayload(USD_PAYMENT);
    expect(parsed.currency).toBe("840");
    expect(parsed.amountDzd).toBeNull();

    const result = validateQrPayload({
      payload: USD_PAYMENT,
      expectedAmountDzd: 1500,
      registry: REGISTRY,
    });
    expect(result.ok).toBe(false);
    expect(result.currency).toBe("840");
    expect(result.hardRejects).toContain("unsupported_currency");
    // The amount is not "missing": the currency itself is unsupported.
    expect(result.hardRejects).not.toContain("amount_missing");
    expect(result.hardRejects).not.toContain("amount_mismatch");
    expect(reasonCodes(result)).toContain("RC_QR_UNSUPPORTED_CURRENCY");

    const dzd = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      expectedAmountDzd: 1500,
      registry: REGISTRY,
    });
    expect(dzd.currency).toBe("012");
    expect(dzd.hardRejects).not.toContain("unsupported_currency");
  });

  it("validates expectedAmountDzd for every payload kind", () => {
    expect(() =>
      validateQrPayload({
        payload: COLLECT_REQUEST,
        expectedAmountDzd: Number.NaN,
        registry: REGISTRY,
      }),
    ).toThrow("expectedAmountDzd must be a finite number");

    expect(() =>
      validateQrPayload({
        payload: COLLECT_REQUEST,
        expectedAmountDzd: -1,
        registry: REGISTRY,
      }),
    ).toThrow("expectedAmountDzd must be greater than or equal to 0");
  });

  it("hashes merchant identifiers in customer-visible reason details", () => {
    const results = [
      validateQrPayload({ payload: DYNAMIC_PAYMENT, registry: [] }),
      validateQrPayload({
        payload: DYNAMIC_PAYMENT,
        registry: [{ ...VERIFIED_MERCHANT, status: "unknown" }],
      }),
      validateQrPayload({
        payload: DYNAMIC_PAYMENT,
        registry: [{ ...VERIFIED_MERCHANT, status: "suspended" }],
      }),
    ];

    for (const result of results) {
      for (const reason of result.reasonCodes) {
        expect(reason.detail).not.toContain("M-0001");
      }
    }
    expect(results[0]?.reasonCodes.some((reason) => reason.detail.includes(MERCHANT_ID_HASH))).toBe(
      true,
    );
  });

  it("emits at least one well-formed reason code for every hard reject", () => {
    const rejected: QrValidationResult[] = [
      validateQrPayload({ payload: TAMPERED_PAYMENT, registry: REGISTRY }),
      validateQrPayload({ payload: TRUNCATED_PAYLOAD, registry: REGISTRY }),
      validateQrPayload({ payload: URL_PAYLOAD, registry: REGISTRY }),
      validateQrPayload({ payload: COLLECT_REQUEST, registry: REGISTRY }),
      validateQrPayload({ payload: DYNAMIC_PAYMENT, registry: [] }),
      validateQrPayload({
        payload: DYNAMIC_PAYMENT,
        registry: [{ ...VERIFIED_MERCHANT, status: "suspended" }],
      }),
      validateQrPayload({ payload: DYNAMIC_PAYMENT, expectedAmountDzd: 10, registry: REGISTRY }),
      validateQrPayload({
        payload: STATIC_PAYMENT_NO_AMOUNT,
        expectedAmountDzd: 10,
        registry: REGISTRY,
      }),
    ];

    for (const result of rejected) {
      expect(result.ok).toBe(false);
      expect(result.hardRejects.length).toBeGreaterThan(0);
      expect(result.reasonCodes.length).toBeGreaterThan(0);
      for (const reason of result.reasonCodes) {
        expect(["rule", "signal"]).toContain(reason.source);
        expect(reason.code.startsWith("RC_QR_")).toBe(true);
        expect(reason.label.length).toBeGreaterThan(0);
        expect(reason.detail.length).toBeGreaterThan(0);
      }
      const codes = reasonCodes(result);
      expect(new Set(codes).size).toBe(codes.length);
    }
  });
});

describe("QR source evidence and merchant reputation warnings", () => {
  const NOW = "2026-12-15T12:00:00Z";

  it("treats the source as self-declared evidence, never as camera detection", () => {
    const gallery = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: REGISTRY,
      source: "gallery",
    });
    expect(gallery.ok).toBe(true);
    expect(gallery.warnings).toContain("gallery_scan");
    expect(
      gallery.reasonCodes.find((reason) => reason.code === "RC_QR_GALLERY_SCAN")?.detail,
    ).toContain("self-declared");

    // "camera" is only what the caller claims; it adds no warning but is not
    // verified either (the validator has no camera access).
    const camera = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: REGISTRY,
      source: "camera",
    });
    expect(camera.warnings).toEqual([]);
  });

  it("warns on a merchant first seen recently, without blocking the payment", () => {
    const recent: MerchantRegistryEntry = {
      ...VERIFIED_MERCHANT,
      firstSeenAt: "2026-12-10T00:00:00Z",
    };
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: [recent],
      now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(result.warnings).toContain("new_merchant");
    expect(reasonCodes(result)).toContain("RC_QR_NEW_MERCHANT");

    // Same merchant a year later: no longer new.
    const later = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: [recent],
      now: "2027-12-15T12:00:00Z",
    });
    expect(later.warnings).not.toContain("new_merchant");
  });

  it("warns on reported merchant activity and includes the count", () => {
    const reported: MerchantRegistryEntry = {
      ...VERIFIED_MERCHANT,
      reportedActivityCount: 3,
    };
    const result = validateQrPayload({ payload: DYNAMIC_PAYMENT, registry: [reported], now: NOW });
    expect(result.ok).toBe(true);
    expect(result.warnings).toContain("reported_activity");
    const reason = result.reasonCodes.find(
      (candidate) => candidate.code === "RC_QR_REPORTED_ACTIVITY",
    );
    expect(reason?.detail).toContain("3");
    // The merchant id is referenced by hash, never copied into the detail.
    expect(reason?.detail).not.toContain(VERIFIED_MERCHANT.merchantId);
  });

  it("ignores an invalid firstSeenAt instead of crashing", () => {
    const result = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: [{ ...VERIFIED_MERCHANT, firstSeenAt: "not-a-date" }],
      now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(result.warnings).not.toContain("new_merchant");
  });

  it("defense profile suppresses reputation warnings only when named", () => {
    const reported: MerchantRegistryEntry = {
      ...VERIFIED_MERCHANT,
      firstSeenAt: "2026-12-10T00:00:00Z",
      reportedActivityCount: 1,
    };
    const suppressed = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: [reported],
      now: NOW,
      defenseProfile: { disabled: ["merchant_reputation_warnings"] },
    });
    expect(suppressed.warnings).not.toContain("new_merchant");
    expect(suppressed.warnings).not.toContain("reported_activity");

    const otherControl = validateQrPayload({
      payload: DYNAMIC_PAYMENT,
      registry: [reported],
      now: NOW,
      defenseProfile: { disabled: ["merchant_name"] },
    });
    expect(otherControl.warnings).toContain("new_merchant");
    expect(otherControl.warnings).toContain("reported_activity");
  });
});
