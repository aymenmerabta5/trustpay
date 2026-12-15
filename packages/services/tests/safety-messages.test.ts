import { describe, expect, it } from "bun:test";
import {
  buildQrConfirmation,
  formatAmount,
  reasonCodeToSafetyMessage,
  type SafetyLocale,
  type SafetySeverity,
} from "../src/risk/safety/messages";

const LOCALES: readonly SafetyLocale[] = ["en", "fr", "ar"];

// Every reason code the detector can emit (policy.ts), plus the app-level
// codes. Kept as a literal list so a removed mapping fails this test.
const REASON_CODES = [
  "RC_NEW_DEVICE",
  "RC_VELOCITY_1H",
  "RC_AMOUNT_ANOMALY",
  "RC_FAILED_PINS",
  "RC_IP_MISMATCH",
  "RC_GEO_MISMATCH",
  "RC_SIM_SWAP_PATTERN",
  "RC_PHISHING_CHANNEL",
  "RC_MERCHANT_RISK",
  "RC_MODEL_HIGH_SCORE",
  "RC_BLACKLIST_MATCH",
  "RC_BURST_NEW_DEVICE",
  "RC_STEP_UP_CHALLENGE",
  "RC_SETTLEMENT_HOLD",
  "RC_EXPECTED_LOSS_BLOCK",
  "RC_QR_TAMPERED",
  "RC_QR_URL_SCHEME",
  "RC_QR_COLLECT_REQUEST",
  "RC_QR_NON_PAYMENT",
  "RC_QR_UNKNOWN_MERCHANT",
  "RC_QR_SUSPENDED_MERCHANT",
  "RC_QR_MERCHANT_MISMATCH",
  "RC_QR_MERCHANT_NAME_MISMATCH",
  "RC_QR_AMOUNT_MISMATCH",
  "RC_QR_AMOUNT_MISSING",
  "RC_QR_UNSUPPORTED_CURRENCY",
  "RC_QR_STATIC_CODE",
  "RC_QR_GALLERY_SCAN",
  "RC_QR_NEW_MERCHANT",
  "RC_QR_REPORTED_ACTIVITY",
] as const;

const EXPECTED_SEVERITY: Record<(typeof REASON_CODES)[number], SafetySeverity> = {
  RC_NEW_DEVICE: "warning",
  RC_VELOCITY_1H: "warning",
  RC_AMOUNT_ANOMALY: "warning",
  RC_FAILED_PINS: "warning",
  RC_IP_MISMATCH: "warning",
  RC_GEO_MISMATCH: "warning",
  RC_SIM_SWAP_PATTERN: "danger",
  RC_PHISHING_CHANNEL: "danger",
  RC_MERCHANT_RISK: "warning",
  RC_MODEL_HIGH_SCORE: "danger",
  RC_BLACKLIST_MATCH: "danger",
  RC_BURST_NEW_DEVICE: "warning",
  RC_STEP_UP_CHALLENGE: "info",
  RC_SETTLEMENT_HOLD: "warning",
  RC_EXPECTED_LOSS_BLOCK: "danger",
  RC_QR_TAMPERED: "danger",
  RC_QR_URL_SCHEME: "danger",
  RC_QR_COLLECT_REQUEST: "danger",
  RC_QR_NON_PAYMENT: "warning",
  RC_QR_UNKNOWN_MERCHANT: "danger",
  RC_QR_SUSPENDED_MERCHANT: "danger",
  RC_QR_MERCHANT_MISMATCH: "danger",
  RC_QR_MERCHANT_NAME_MISMATCH: "danger",
  RC_QR_AMOUNT_MISMATCH: "danger",
  RC_QR_AMOUNT_MISSING: "warning",
  RC_QR_UNSUPPORTED_CURRENCY: "danger",
  RC_QR_STATIC_CODE: "info",
  RC_QR_GALLERY_SCAN: "warning",
  RC_QR_NEW_MERCHANT: "warning",
  RC_QR_REPORTED_ACTIVITY: "danger",
};

const ARABIC_SCRIPT = /[\u0600-\u06FF]/;

describe("reasonCodeToSafetyMessage", () => {
  it("maps every detector reason code in every locale", () => {
    for (const code of REASON_CODES) {
      for (const locale of LOCALES) {
        const message = reasonCodeToSafetyMessage(code, locale);
        expect(message.code).toBe(code);
        expect(message.severity).toBe(EXPECTED_SEVERITY[code]);
        expect(message.title.trim().length).toBeGreaterThan(0);
        expect(message.body.trim().length).toBeGreaterThan(0);
        expect(message.body).not.toContain("undefined");
      }
    }
  });

  it("returns real French and Arabic translations, not the English copy", () => {
    const english = reasonCodeToSafetyMessage("RC_NEW_DEVICE", "en");
    const french = reasonCodeToSafetyMessage("RC_NEW_DEVICE", "fr");
    const arabic = reasonCodeToSafetyMessage("RC_NEW_DEVICE", "ar");
    expect(french.title).not.toBe(english.title);
    expect(french.body).not.toBe(english.body);
    expect(french.body.length).toBeGreaterThan(0);
    expect(arabic.title).toMatch(ARABIC_SCRIPT);
    expect(arabic.body).toMatch(ARABIC_SCRIPT);
    expect(arabic.body).not.toBe(english.body);
  });

  it("normalizes code casing and whitespace", () => {
    expect(reasonCodeToSafetyMessage("  rc_new_device  ", "en").code).toBe("RC_NEW_DEVICE");
  });

  it("falls back to a generic cautious message for unknown codes", () => {
    for (const locale of LOCALES) {
      const message = reasonCodeToSafetyMessage("RC_NOT_A_REAL_CODE", locale);
      expect(message.code).toBe("RC_NOT_A_REAL_CODE");
      expect(message.severity).toBe("warning");
      expect(message.title.trim().length).toBeGreaterThan(0);
      expect(message.body.trim().length).toBeGreaterThan(0);
      expect(message.body).not.toContain("undefined");
    }
    const generic = reasonCodeToSafetyMessage("RC_NOT_A_REAL_CODE", "en");
    expect(generic.title).toBe(reasonCodeToSafetyMessage("", "en").title);
    expect(reasonCodeToSafetyMessage("", "en").code).toBe("RC_UNKNOWN");
  });

  it("interpolates named params", () => {
    expect(
      reasonCodeToSafetyMessage("RC_MERCHANT_RISK", "en", { merchant: "Café El Djazair" }).body,
    ).toContain("Café El Djazair");
    expect(
      reasonCodeToSafetyMessage("RC_AMOUNT_ANOMALY", "fr", { amount: "2 500 DZD" }).body,
    ).toContain("2 500 DZD");
    expect(reasonCodeToSafetyMessage("RC_VELOCITY_1H", "en", { count: 7 }).body).toContain(
      "7 payments",
    );
    expect(reasonCodeToSafetyMessage("RC_BURST_NEW_DEVICE", "ar", { count: 4 }).body).toContain(
      "4",
    );
  });

  it("leaves a neutral phrase when params are missing", () => {
    expect(reasonCodeToSafetyMessage("RC_VELOCITY_1H", "en").body).toContain("several payments");
    expect(reasonCodeToSafetyMessage("RC_VELOCITY_1H", "fr").body).toContain("plusieurs paiements");
    expect(reasonCodeToSafetyMessage("RC_VELOCITY_1H", "ar").body).toContain("عدة دفعات");
    expect(reasonCodeToSafetyMessage("RC_MERCHANT_RISK", "en").body).toContain("This merchant");
    expect(reasonCodeToSafetyMessage("RC_SETTLEMENT_HOLD", "fr").body).toContain("Ce montant");
  });

  it("never renders undefined, null, NaN, empty or template braces for bad params", () => {
    const badParams: Record<string, string | number>[] = [
      {},
      { amount: "undefined" },
      { merchant: "   " },
      { count: Number.NaN },
      { count: Number.POSITIVE_INFINITY },
      { amount: "null" },
    ];
    for (const code of REASON_CODES) {
      for (const locale of LOCALES) {
        for (const params of badParams) {
          const message = reasonCodeToSafetyMessage(code, locale, params);
          const text = `${message.title} ${message.body}`;
          expect(text).not.toContain("undefined");
          expect(text).not.toContain("NaN");
          expect(text).not.toContain("null");
          expect(text).not.toContain("{{");
          expect(text).not.toContain("}}");
        }
      }
    }
  });

  it("does not re-expand placeholders found inside a param value", () => {
    const message = reasonCodeToSafetyMessage("RC_MERCHANT_RISK", "en", {
      merchant: "{{amount}}",
    });
    expect(message.body).toContain("{{amount}}");
    expect(message.body).not.toContain("This amount");
  });
});

const GROUPING: Record<SafetyLocale, string> = { en: ",", fr: "\u202F", ar: "." };
const DECIMAL: Record<SafetyLocale, string> = { en: ".", fr: ",", ar: "," };

// Parse a formatted amount back to integer minor units so a property test can
// check rounding independently of the grouping/decimal separators.
function parseMinor(text: string, locale: SafetyLocale): number {
  const numeric = text.replace(/ [A-Z]{3}$/, "");
  const normalized = numeric.split(GROUPING[locale]).join("").replace(DECIMAL[locale], ".");
  return Math.round(Number(normalized) * 100);
}

describe("formatAmount", () => {
  it("formats DZD with locale-aware grouping", () => {
    expect(formatAmount(0, "DZD", "en")).toBe("0.00 DZD");
    expect(formatAmount(2_500.5, "DZD", "en")).toBe("2,500.50 DZD");
    expect(formatAmount(1_000_000, "DZD", "en")).toBe("1,000,000.00 DZD");

    expect(formatAmount(0, "DZD", "fr")).toBe("0,00 DZD");
    expect(formatAmount(2_500.5, "DZD", "fr")).toBe("2\u202F500,50 DZD");
    expect(formatAmount(1_000_000, "DZD", "fr")).toBe("1\u202F000\u202F000,00 DZD");

    expect(formatAmount(0, "DZD", "ar")).toBe("0,00 DZD");
    expect(formatAmount(2_500.5, "DZD", "ar")).toBe("2.500,50 DZD");
    expect(formatAmount(1_000_000, "DZD", "ar")).toBe("1.000.000,00 DZD");
  });

  it("rounds in minor units so half a cent is never lost at any magnitude", () => {
    expect(formatAmount(0.005, "DZD", "en")).toBe("0.01 DZD");
    expect(formatAmount(10.005, "DZD", "en")).toBe("10.01 DZD");
    expect(formatAmount(10.075, "DZD", "en")).toBe("10.08 DZD");
    expect(formatAmount(1_234_567.005, "DZD", "en")).toBe("1,234,567.01 DZD");
    expect(formatAmount(2_500.5, "DZD", "en")).toBe("2,500.50 DZD");
    expect(formatAmount(1e9, "DZD", "en")).toBe("1,000,000,000.00 DZD");
    expect(formatAmount(1_234_567.005, "DZD", "fr")).toBe("1\u202F234\u202F567,01 DZD");
    expect(formatAmount(1_234_567.005, "DZD", "ar")).toBe("1.234.567,01 DZD");
  });

  it("stays within half a cent of the input across magnitudes and locales", () => {
    const magnitudes = [0, 0.005, 10.075, 1_234_567.005, 2_500.5, 1e9] as const;
    for (const locale of LOCALES) {
      for (const amount of magnitudes) {
        const parsedMinor = parseMinor(formatAmount(amount, "DZD", locale), locale);
        expect(Math.abs(parsedMinor / 100 - amount)).toBeLessThanOrEqual(0.005 + 1e-9);
      }
    }
  });

  it("keeps the sign and normalizes the currency", () => {
    expect(formatAmount(-2_500.5, "DZD", "en")).toBe("-2,500.50 DZD");
    expect(formatAmount(2_500.5, " dzd ", "en")).toBe("2,500.50 DZD");
    expect(formatAmount(2_500.5, "", "en")).toBe("2,500.50 DZD");
  });

  it("returns a clear fallback for non-finite amounts instead of 0.00", () => {
    for (const locale of LOCALES) {
      expect(formatAmount(Number.NaN, "DZD", locale)).toBe("-");
      expect(formatAmount(Number.POSITIVE_INFINITY, "DZD", locale)).toBe("-");
      expect(formatAmount(Number.NEGATIVE_INFINITY, "DZD", locale)).toBe("-");
    }
  });
});

describe("buildQrConfirmation", () => {
  it("builds a warning-free confirmation with exact lines", () => {
    const copy = buildQrConfirmation({
      merchantName: "Café Central",
      amountDzd: 2_500.5,
      currency: "DZD",
      warnings: [],
      locale: "en",
    });
    expect(copy.headline).toBe("Check the payment details");
    expect(copy.amountLine).toBe("Amount: 2,500.50 DZD");
    expect(copy.merchantLine).toBe("Merchant: Café Central");
    expect(copy.warningLines).toEqual([]);
    expect(copy.confirmLabel).toBe("Confirm payment");
    expect(copy.cancelLabel).toBe("Cancel");
    expect(copy.canConfirm).toBe(true);
  });

  it("changes the headline and localizes warning lines when warnings exist", () => {
    const withoutWarnings = buildQrConfirmation({
      merchantName: "Café Central",
      amountDzd: 2_500.5,
      currency: "DZD",
      warnings: [],
      locale: "fr",
    });
    const copy = buildQrConfirmation({
      merchantName: "Café Central",
      amountDzd: 2_500.5,
      currency: "DZD",
      warnings: ["RC_NEW_DEVICE", "RC_SIM_SWAP_PATTERN"],
      locale: "fr",
    });
    expect(copy.headline).not.toBe(withoutWarnings.headline);
    expect(copy.headline).toBe("Attention : vérifiez ce paiement");
    expect(copy.amountLine).toBe("Montant : 2\u202F500,50 DZD");
    expect(copy.merchantLine).toBe("Commerçant : Café Central");
    expect(copy.warningLines).toHaveLength(2);
    expect(copy.warningLines[0]).toContain("Nouvel appareil");
    expect(copy.warningLines[1]).toContain("Échange de SIM possible");
    expect(copy.confirmLabel).toBe("Confirmer le paiement");
    expect(copy.cancelLabel).toBe("Annuler");
    expect(copy.canConfirm).toBe(true);
  });

  it("localizes the whole sheet in Arabic and falls back for a blank merchant", () => {
    const copy = buildQrConfirmation({
      merchantName: "   ",
      amountDzd: 2_500.5,
      currency: "DZD",
      warnings: ["RC_PHISHING_CHANNEL"],
      locale: "ar",
    });
    expect(copy.headline).toMatch(ARABIC_SCRIPT);
    expect(copy.amountLine).toBe("المبلغ: 2.500,50 DZD");
    expect(copy.merchantLine).toBe("التاجر: تاجر غير معروف");
    expect(copy.warningLines).toHaveLength(1);
    expect(copy.warningLines[0]).toMatch(ARABIC_SCRIPT);
    expect(copy.confirmLabel).toMatch(ARABIC_SCRIPT);
    expect(copy.cancelLabel).toMatch(ARABIC_SCRIPT);
    expect(copy.canConfirm).toBe(true);
  });

  it("shows an explicit unavailable amount and blocks confirmation for invalid amounts", () => {
    const invalidAmounts = [0, -1, Number.NaN, Number.POSITIVE_INFINITY] as const;
    for (const locale of LOCALES) {
      for (const amountDzd of invalidAmounts) {
        const copy = buildQrConfirmation({
          merchantName: "Shop",
          amountDzd,
          currency: "DZD",
          warnings: [],
          locale,
        });
        expect(copy.canConfirm).toBe(false);
        expect(copy.amountLine).not.toContain("0.00");
        expect(copy.amountLine).not.toContain("NaN");
        expect(copy.amountLine).not.toContain("undefined");
        expect(copy.confirmLabel.trim().length).toBeGreaterThan(0);
        expect(copy.cancelLabel.trim().length).toBeGreaterThan(0);
      }
    }
    const build = (amountDzd: number, locale: SafetyLocale) =>
      buildQrConfirmation({
        merchantName: "Shop",
        amountDzd,
        currency: "DZD",
        warnings: [],
        locale,
      });
    expect(build(0, "en").amountLine).toBe("Amount: unavailable");
    expect(build(Number.NaN, "fr").amountLine).toBe("Montant : indisponible");
    expect(build(-5, "ar").amountLine).toBe("المبلغ: غير متاح");
  });

  it("keeps sub-cent positive amounts confirmable with their rounded amount", () => {
    const copy = buildQrConfirmation({
      merchantName: "Shop",
      amountDzd: 0.005,
      currency: "DZD",
      warnings: [],
      locale: "en",
    });
    expect(copy.canConfirm).toBe(true);
    expect(copy.amountLine).toBe("Amount: 0.01 DZD");
  });

  it("keeps unknown warning codes as a generic line and never leaks undefined", () => {
    for (const locale of LOCALES) {
      const copy = buildQrConfirmation({
        merchantName: "Shop",
        amountDzd: 100,
        currency: "DZD",
        warnings: ["RC_MYSTERY", "RC_NEW_DEVICE"],
        locale,
      });
      expect(copy.warningLines).toHaveLength(2);
      for (const line of copy.warningLines) {
        expect(line.trim().length).toBeGreaterThan(0);
        expect(line).not.toContain("undefined");
      }
      expect(`${copy.headline} ${copy.amountLine} ${copy.merchantLine}`).not.toContain("undefined");
      expect(copy.canConfirm).toBe(true);
    }
  });
});
