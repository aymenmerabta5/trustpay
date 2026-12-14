import { describe, expect, test } from "bun:test";
import { redactSensitiveText } from "../../src/privacy/redact";

function redacted(input: string): string {
  return redactSensitiveText(input).text;
}

describe("redactSensitiveText", () => {
  test("redacts Luhn-valid card numbers with any supported separator", () => {
    expect(redacted("4242 4242 4242 4242")).toBe("[REDACTED_CARD]");
    expect(redacted("4242-4242-4242-4242")).toBe("[REDACTED_CARD]");
    expect(redacted("4242.4242.4242.4242")).toBe("[REDACTED_CARD]");
    expect(redacted("4222222222222")).toBe("[REDACTED_CARD]");
    expect(redacted("pay with 4242 4242 4242 4242 now")).toBe("pay with [REDACTED_CARD] now");
  });

  test("leaves card-like numbers that fail Luhn or the length bounds", () => {
    expect(redacted("4242 4242 4242 4241")).toBe("4242 4242 4242 4241");
    expect(redacted("4242 4242 4242")).toBe("4242 4242 4242");
    expect(redacted("4242 4242 4242 4242 4242")).toBe("4242 4242 4242 4242 4242");
    expect(redacted("id4242424242424242")).toBe("id4242424242424242");
  });

  test("matches card numbers written with Arabic-Indic, Extended Arabic-Indic and fullwidth digits", () => {
    expect(redacted("بطاقة ٤٢٤٢ ٤٢٤٢ ٤٢٤٢ ٤٢٤٢")).toBe("بطاقة [REDACTED_CARD]");
    expect(redacted("۴۲۴۲ ۴۲۴۲ ۴۲۴۲ ۴۲۴۲")).toBe("[REDACTED_CARD]");
    expect(redacted("４２４２ ４２４２ ４２４２ ４２４２")).toBe("[REDACTED_CARD]");
  });

  test("redacts mod-97 valid IBANs and leaves invalid ones", () => {
    expect(redacted("GB82 WEST 1234 5698 7654 32")).toBe("[REDACTED_IBAN]");
    expect(redacted("IBAN: DE89 3704 0044 0532 0130 00")).toBe("IBAN: [REDACTED_IBAN]");
    expect(redacted("gb82 west 1234 5698 7654 32")).toBe("[REDACTED_IBAN]");
    expect(redacted("GB82 WEST 1234 5698 7654 33")).toBe("GB82 WEST 1234 5698 7654 33");
    expect(redacted("FR76 3000")).toBe("FR76 3000");
  });

  test("redacts 3-4 digit CVVs only next to a context keyword", () => {
    expect(redacted("CVV: 123")).toBe("CVV: [REDACTED_CVV]");
    expect(redacted("cvc=4567")).toBe("cvc=[REDACTED_CVV]");
    expect(redacted("cryptogramme 321")).toBe("cryptogramme [REDACTED_CVV]");
    expect(redacted("رمز التحقق: ١٢٣")).toBe("رمز التحقق: [REDACTED_CVV]");
    expect(redacted("123 (cvv)")).toBe("[REDACTED_CVV] (cvv)");
    expect(redacted("order 123 and code 4567")).toBe("order 123 and code 4567");
  });

  test("redacts password assignments in English, French and Arabic", () => {
    expect(redacted("password: hunter2")).toBe("password: [REDACTED_PASSWORD]");
    expect(redacted("passwd=letmein")).toBe("passwd=[REDACTED_PASSWORD]");
    expect(redacted("pwd: 1234")).toBe("pwd: [REDACTED_PASSWORD]");
    expect(redacted('mot de passe : "secret value"')).toBe("mot de passe : [REDACTED_PASSWORD]");
    expect(redacted("كلمة المرور: سر")).toBe("كلمة المرور: [REDACTED_PASSWORD]");
    expect(redacted("كلمة السر=1234")).toBe("كلمة السر=[REDACTED_PASSWORD]");
    expect(redacted("password manager")).toBe("password manager");
  });

  test("redacts every supported secret shape", () => {
    expect(redacted("tp_test_abc123")).toBe("[REDACTED_SECRET]");
    expect(redacted("tp_live_abc123")).toBe("[REDACTED_SECRET]");
    expect(redacted("whsec_abc123")).toBe("[REDACTED_SECRET]");
    expect(redacted("sk_live_abc123")).toBe("[REDACTED_SECRET]");
    expect(redacted("pk_test_abc123")).toBe("[REDACTED_SECRET]");
    expect(redacted("rk_live_abc123")).toBe("[REDACTED_SECRET]");
    expect(redacted("Authorization: Bearer abc.def.ghi")).toBe(
      "Authorization: Bearer [REDACTED_SECRET]",
    );
    expect(redacted("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl")).toBe(
      "[REDACTED_SECRET]",
    );
    const pem =
      "before\n-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----\nafter";
    expect(redacted(pem)).toBe("before\n[REDACTED_SECRET]\nafter");
  });

  test("does not redact dates, phone numbers, order ids or plain amounts", () => {
    const input = "2026-12-14 +1 555 123 4567 ORD-2024-123456 1,234.56 USD";
    expect(redacted(input)).toBe(input);
    expect(redactSensitiveText(input).findings).toEqual([]);
  });

  test("is idempotent", () => {
    const input =
      "card 4242 4242 4242 4242, iban GB82 WEST 1234 5698 7654 32, cvv: 123, password: hunter2, sk_live_abc123";
    const once = redactSensitiveText(input);
    const twice = redactSensitiveText(once.text);
    expect(twice.text).toBe(once.text);
    expect(redactSensitiveText(twice.text).text).toBe(once.text);
  });

  test("counts multiple occurrences and sorts findings by kind", () => {
    const result = redactSensitiveText(
      "4242 4242 4242 4242 then 4242 4242 4242 4242 then GB82 WEST 1234 5698 7654 32 then cvv 123",
    );
    expect(result.findings).toEqual([
      { kind: "card", count: 2 },
      { kind: "cvv", count: 1 },
      { kind: "iban", count: 1 },
    ]);
    expect(JSON.stringify(result.findings)).not.toContain("4242");
  });

  test("returns no findings for empty input", () => {
    expect(redactSensitiveText("")).toEqual({ text: "", findings: [] });
  });
});
