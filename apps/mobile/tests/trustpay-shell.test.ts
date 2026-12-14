import { describe, expect, it } from "bun:test";
import {
  deepLinkHref,
  parseTrustpayToken,
  TRUSTPAY_TOKEN_MAX_LENGTH,
} from "../src/features/app-shell/deep-link-model";
import { TRUSTPAY_MOBILE_NAVIGATION } from "../src/features/app-shell/navigation";
import { shouldRelockOnBackground, shouldShowBiometricGate } from "../src/features/biometric/model";
import { deepMergeMessages, translate } from "../src/lib/i18n-model";
import appJson from "../app.json";

describe("trustpay deep-link token parsing", () => {
  it("accepts opaque tokens", () => {
    expect(parseTrustpayToken("abc-123_XYZ")).toBe("abc-123_XYZ");
    expect(parseTrustpayToken("  tok.en~1  ")).toBe("tok.en~1");
  });

  it("rejects missing, malformed, and over-long tokens", () => {
    expect(parseTrustpayToken(undefined)).toBeNull();
    expect(parseTrustpayToken("")).toBeNull();
    expect(parseTrustpayToken("   ")).toBeNull();
    expect(parseTrustpayToken(["a", "b"])).toBeNull();
    expect(parseTrustpayToken("a/b")).toBeNull();
    expect(parseTrustpayToken("-leading-dash")).toBeNull();
    expect(parseTrustpayToken("x".repeat(TRUSTPAY_TOKEN_MAX_LENGTH + 1))).toBeNull();
  });

  it("builds pay/request hrefs from a validated token", () => {
    expect(deepLinkHref("pay", "t1")).toBe("/pay/t1");
    expect(deepLinkHref("request", "t2")).toBe("/request/t2");
  });

  it("declares the trustpay scheme for deep links", () => {
    expect(appJson.expo.scheme).toBe("trustpay");
  });
});

describe("biometric gate policy", () => {
  it("never gates unauthenticated or unsupported (web) sessions", () => {
    expect(
      shouldShowBiometricGate({
        platform: "ios",
        authenticated: false,
        unlockedThisSession: false,
        availability: "available",
      }),
    ).toBe(false);
    expect(
      shouldShowBiometricGate({
        platform: "web",
        authenticated: true,
        unlockedThisSession: false,
        availability: "unsupported",
      }),
    ).toBe(false);
  });

  it("gates authenticated native sessions until unlocked, available or fallback", () => {
    for (const availability of ["available", "unavailable"] as const) {
      expect(
        shouldShowBiometricGate({
          platform: "android",
          authenticated: true,
          unlockedThisSession: false,
          availability,
        }),
      ).toBe(true);
      expect(
        shouldShowBiometricGate({
          platform: "android",
          authenticated: true,
          unlockedThisSession: true,
          availability,
        }),
      ).toBe(false);
    }
  });

  it("re-locks on background only when a real prompt exists", () => {
    expect(shouldRelockOnBackground({ availability: "available", wasUnlocked: true })).toBe(true);
    expect(shouldRelockOnBackground({ availability: "unavailable", wasUnlocked: true })).toBe(
      false,
    );
  });
});

describe("mobile TrustPay navigation entries", () => {
  it("references the agreed slice routes exactly once each", () => {
    expect(TRUSTPAY_MOBILE_NAVIGATION.map((entry) => entry.href)).toEqual([
      "/wallet",
      "/send",
      "/request",
      "/transactions",
      "/profile",
    ]);
    expect(new Set(TRUSTPAY_MOBILE_NAVIGATION.map((entry) => entry.id)).size).toBe(
      TRUSTPAY_MOBILE_NAVIGATION.length,
    );
  });
});

describe("mobile i18n fragment merge", () => {
  it("deep-merges fragments with fragment winning on conflict", () => {
    const merged = deepMergeMessages(
      { appShell: { deepLink: { payTitle: "Base" } }, keep: "base" },
      { appShell: { deepLink: { payOpening: "Opening" } } },
    );
    expect(merged).toEqual({
      appShell: { deepLink: { payTitle: "Base", payOpening: "Opening" } },
      keep: "base",
    });
  });

  it("resolves shell fragment copy in en/fr/ar", () => {
    expect(translate("en", "biometric.title")).toBe("Unlock TrustPay");
    expect(translate("fr", "biometric.continue")).toBe("Continuer");
    expect(translate("ar", "appShell.deepLink.payTitle")).toContain("الدفع");
    expect(translate("en", "appShell.deepLink.invalidTitle")).toBe("Link unavailable");
  });
});
