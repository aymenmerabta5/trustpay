import { describe, expect, it } from "bun:test";

import {
  MERCHANT_COMPLAINT_RATE_THRESHOLD,
  MS_PER_DAY,
  SIM_CHANGE_TRUST_WINDOW_DAYS,
  YOUNG_BENEFICIARY_MAX_AGE_DAYS,
  deriveTrustSignals,
  hashTrustIdentifier,
  trustReasonCodes,
  type MerchantTrustTier,
  type TrustSignalInput,
  type TrustSignals,
} from "../src/risk/fraud/trust-signals";

const NOW = new Date("2026-06-01T12:00:00.000Z");

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * MS_PER_DAY);
}

function daysAhead(days: number): Date {
  return new Date(NOW.getTime() + days * MS_PER_DAY);
}

function input(overrides: Partial<TrustSignalInput> = {}): TrustSignalInput {
  return { now: NOW, device: {}, ...overrides };
}

function codes(signals: TrustSignals): string[] {
  return trustReasonCodes(signals).map((reason) => reason.code);
}

describe("deriveTrustSignals: shape and defaults", () => {
  it("returns the documented shape for empty history", () => {
    expect(deriveTrustSignals(input())).toEqual({
      deviceBindingIdHash: null,
      deviceBound: 0,
      deviceBoundAgeDays: null,
      simChangedRecently: 0,
      simChangedAgeDays: null,
      deviceIntegrity: { attested: false, emulator: false, rooted: false, hookDetected: false },
      beneficiarySeenBefore: 0,
      beneficiaryAgeDays: null,
      beneficiaryTxnCount: 0,
      beneficiaryFraudRate: null,
      beneficiaryTrusted: 0,
      merchantTrustTier: "standard",
      merchantComplaintRate30d: null,
      merchantTrusted: 0,
    });
  });

  it("accepts ISO strings as well as Date values", () => {
    const fromDate = deriveTrustSignals(
      input({
        now: NOW,
        device: { bindingId: "d-1", boundAt: daysAgo(3) },
        simChangedAt: daysAgo(2),
      }),
    );
    const fromString = deriveTrustSignals(
      input({
        now: NOW.toISOString(),
        device: { bindingId: "d-1", boundAt: daysAgo(3).toISOString() },
        simChangedAt: daysAgo(2).toISOString(),
      }),
    );
    expect(fromString).toEqual(fromDate);
    expect(fromDate.deviceBoundAgeDays).toBe(3);
  });
});

describe("beneficiary history", () => {
  it("treats a first-time beneficiary as new", () => {
    const signals = deriveTrustSignals(input({ beneficiary: { id: "ben-1" } }));
    expect(signals.beneficiarySeenBefore).toBe(0);
    expect(signals.beneficiaryAgeDays).toBeNull();
    expect(signals.beneficiaryTxnCount).toBe(0);
    expect(signals.beneficiaryFraudRate).toBeNull();
    expect(codes(signals)).toContain("RC_NEW_BENEFICIARY");
  });

  it("treats missing beneficiary data as new (absence is not trust)", () => {
    const signals = deriveTrustSignals(input());
    expect(signals.beneficiarySeenBefore).toBe(0);
    expect(codes(signals)).toContain("RC_NEW_BENEFICIARY");
  });

  it("computes age and fraud rate for a known beneficiary", () => {
    const signals = deriveTrustSignals(
      input({
        beneficiary: {
          id: "ben-2",
          firstSeenAt: daysAgo(30),
          txnCount: 10,
          confirmedFraudCount: 2,
        },
      }),
    );
    expect(signals.beneficiarySeenBefore).toBe(1);
    expect(signals.beneficiaryAgeDays).toBe(30);
    expect(signals.beneficiaryTxnCount).toBe(10);
    expect(signals.beneficiaryFraudRate).toBeCloseTo(0.2);
    expect(codes(signals)).not.toContain("RC_NEW_BENEFICIARY");
    expect(codes(signals)).not.toContain("RC_YOUNG_BENEFICIARY");
  });

  it("flags a known but young beneficiary", () => {
    const signals = deriveTrustSignals(
      input({
        beneficiary: {
          id: "ben-3",
          firstSeenAt: daysAgo(YOUNG_BENEFICIARY_MAX_AGE_DAYS - 1),
          txnCount: 2,
        },
      }),
    );
    expect(signals.beneficiarySeenBefore).toBe(1);
    expect(codes(signals)).toContain("RC_YOUNG_BENEFICIARY");
    expect(codes(signals)).not.toContain("RC_NEW_BENEFICIARY");
  });

  it("does not flag a known beneficiary at the age boundary", () => {
    const signals = deriveTrustSignals(
      input({
        beneficiary: {
          id: "ben-4",
          firstSeenAt: daysAgo(YOUNG_BENEFICIARY_MAX_AGE_DAYS),
          txnCount: 1,
        },
      }),
    );
    expect(codes(signals)).not.toContain("RC_YOUNG_BENEFICIARY");
  });

  it("returns a null fraud rate without transactions", () => {
    const noTxns = deriveTrustSignals(
      input({ beneficiary: { id: "ben-5", firstSeenAt: daysAgo(10), txnCount: 0 } }),
    );
    expect(noTxns.beneficiaryFraudRate).toBeNull();
    const inconsistent = deriveTrustSignals(
      input({
        beneficiary: {
          id: "ben-6",
          firstSeenAt: daysAgo(10),
          txnCount: 0,
          confirmedFraudCount: 2,
        },
      }),
    );
    expect(inconsistent.beneficiaryFraudRate).toBeNull();
  });

  it("clamps negative counts to zero", () => {
    const signals = deriveTrustSignals(
      input({
        beneficiary: {
          id: "ben-7",
          firstSeenAt: daysAgo(5),
          txnCount: -4,
          confirmedFraudCount: -1,
        },
      }),
    );
    expect(signals.beneficiaryTxnCount).toBe(0);
    expect(signals.beneficiaryFraudRate).toBeNull();
  });

  it("clamps the fraud rate to 1 when confirmed frauds exceed transactions", () => {
    const signals = deriveTrustSignals(
      input({
        beneficiary: {
          id: "ben-8",
          firstSeenAt: daysAgo(10),
          txnCount: 3,
          confirmedFraudCount: 5,
        },
      }),
    );
    expect(signals.beneficiaryTxnCount).toBe(3);
    expect(signals.beneficiaryFraudRate).toBe(1);
  });
});

describe("age math", () => {
  it("measures the device binding age in whole days", () => {
    const signals = deriveTrustSignals(
      input({ device: { bindingId: "dev-1", boundAt: daysAgo(3) } }),
    );
    expect(signals.deviceBound).toBe(1);
    expect(signals.deviceBoundAgeDays).toBe(3);
  });

  it("reports 0 days when the binding happened earlier today", () => {
    const twoHoursAgo = new Date(NOW.getTime() - 2 * 3_600_000);
    const signals = deriveTrustSignals(
      input({ device: { bindingId: "dev-1", boundAt: twoHoursAgo } }),
    );
    expect(signals.deviceBoundAgeDays).toBe(0);
  });

  it("reports the SIM change age and the recent flag around the window", () => {
    const inside = deriveTrustSignals(
      input({ simChangedAt: daysAgo(SIM_CHANGE_TRUST_WINDOW_DAYS - 1) }),
    );
    expect(inside.simChangedAgeDays).toBe(SIM_CHANGE_TRUST_WINDOW_DAYS - 1);
    expect(inside.simChangedRecently).toBe(1);

    const boundary = deriveTrustSignals(
      input({ simChangedAt: daysAgo(SIM_CHANGE_TRUST_WINDOW_DAYS) }),
    );
    expect(boundary.simChangedAgeDays).toBe(SIM_CHANGE_TRUST_WINDOW_DAYS);
    expect(boundary.simChangedRecently).toBe(0);

    const outside = deriveTrustSignals(
      input({ simChangedAt: daysAgo(SIM_CHANGE_TRUST_WINDOW_DAYS + 5) }),
    );
    expect(outside.simChangedRecently).toBe(0);
  });

  it("leaves ages null when timestamps are absent", () => {
    const signals = deriveTrustSignals(input());
    expect(signals.deviceBoundAgeDays).toBeNull();
    expect(signals.simChangedAgeDays).toBeNull();
    expect(signals.beneficiaryAgeDays).toBeNull();
  });
});

describe("timestamp validation", () => {
  it("throws on an invalid now", () => {
    expect(() => deriveTrustSignals(input({ now: "not-a-date" }))).toThrow(/now/);
  });

  it("throws on invalid optional timestamps", () => {
    expect(() => deriveTrustSignals(input({ device: { boundAt: "not-a-date" } }))).toThrow(
      /device\.boundAt/,
    );
    expect(() => deriveTrustSignals(input({ simChangedAt: "not-a-date" }))).toThrow(/simChangedAt/);
    expect(() =>
      deriveTrustSignals(input({ beneficiary: { id: "b", firstSeenAt: "not-a-date" } })),
    ).toThrow(/beneficiary\.firstSeenAt/);
  });

  it("clamps future timestamps to 0 days and keeps the conservative signal", () => {
    const device = deriveTrustSignals(
      input({ device: { bindingId: "dev-1", boundAt: daysAhead(1) } }),
    );
    expect(device.deviceBound).toBe(1);
    expect(device.deviceBoundAgeDays).toBe(0);

    const sim = deriveTrustSignals(input({ simChangedAt: daysAhead(1) }));
    expect(sim.simChangedAgeDays).toBe(0);
    expect(sim.simChangedRecently).toBe(1);
    expect(codes(sim)).toContain("RC_SIM_CHANGED");

    const beneficiary = deriveTrustSignals(
      input({ beneficiary: { id: "b-1", firstSeenAt: daysAhead(1), txnCount: 5 } }),
    );
    expect(beneficiary.beneficiarySeenBefore).toBe(0);
    expect(beneficiary.beneficiaryAgeDays).toBe(0);
    expect(codes(beneficiary)).toContain("RC_NEW_BENEFICIARY");
  });

  it("reads zone-less ISO timestamps as UTC instead of host-local time", () => {
    const naive = deriveTrustSignals(
      input({
        now: "2026-06-01T12:00:00",
        device: { bindingId: "d-1", boundAt: "2026-05-29T12:00:00" },
        simChangedAt: "2026-05-30T12:00:00",
        beneficiary: { id: "b-1", firstSeenAt: "2026-05-02T12:00:00", txnCount: 4 },
      }),
    );
    const utc = deriveTrustSignals(
      input({
        now: "2026-06-01T12:00:00Z",
        device: { bindingId: "d-1", boundAt: "2026-05-29T12:00:00Z" },
        simChangedAt: "2026-05-30T12:00:00Z",
        beneficiary: { id: "b-1", firstSeenAt: "2026-05-02T12:00:00Z", txnCount: 4 },
      }),
    );
    expect(naive).toEqual(utc);
    expect(naive.deviceBoundAgeDays).toBe(3);
    expect(naive.simChangedAgeDays).toBe(2);
    expect(naive.beneficiaryAgeDays).toBe(30);
  });
});

describe("device binding and integrity", () => {
  it("flags an unbound device", () => {
    const signals = deriveTrustSignals(input());
    expect(signals.deviceBindingIdHash).toBeNull();
    expect(signals.deviceBound).toBe(0);
    expect(codes(signals)).toContain("RC_DEVICE_UNBOUND");
  });

  it("does not treat an id without a bound timestamp as bound", () => {
    const signals = deriveTrustSignals(input({ device: { bindingId: "dev-1" } }));
    expect(signals.deviceBindingIdHash).toMatch(/^[a-f0-9]{64}$/);
    expect(signals.deviceBound).toBe(0);
    expect(signals.deviceBoundAgeDays).toBeNull();
    expect(codes(signals)).toContain("RC_DEVICE_UNBOUND");
  });

  it("treats an empty binding id as absent", () => {
    const signals = deriveTrustSignals(input({ device: { bindingId: "" } }));
    expect(signals.deviceBindingIdHash).toBeNull();
    expect(signals.deviceBound).toBe(0);
  });

  it("does not flag a bound device", () => {
    const signals = deriveTrustSignals(
      input({ device: { bindingId: "dev-1", boundAt: daysAgo(30) } }),
    );
    expect(signals.deviceBound).toBe(1);
    expect(codes(signals)).not.toContain("RC_DEVICE_UNBOUND");
  });

  it("defaults integrity flags to false when absent", () => {
    const signals = deriveTrustSignals(input({ device: { integrity: null } }));
    expect(signals.deviceIntegrity).toEqual({
      attested: false,
      emulator: false,
      rooted: false,
      hookDetected: false,
    });
    expect(codes(signals)).not.toContain("RC_DEVICE_INTEGRITY");
  });

  it("flags emulator, root and hook detection individually", () => {
    const flags = [{ emulator: true }, { rooted: true }, { hookDetected: true }] as const;
    for (const flag of flags) {
      const signals = deriveTrustSignals(
        input({
          device: {
            integrity: {
              attested: false,
              emulator: false,
              rooted: false,
              hookDetected: false,
              ...flag,
            },
          },
        }),
      );
      expect(signals.deviceIntegrity).toMatchObject(flag);
      expect(codes(signals)).toContain("RC_DEVICE_INTEGRITY");
    }
  });

  it("does not flag a clean attested device", () => {
    const signals = deriveTrustSignals(
      input({
        device: {
          integrity: { attested: true, emulator: false, rooted: false, hookDetected: false },
        },
      }),
    );
    expect(codes(signals)).not.toContain("RC_DEVICE_INTEGRITY");
  });
});

describe("merchant reputation", () => {
  it("defaults tier to standard and trusted to 0 when absent", () => {
    const signals = deriveTrustSignals(input());
    expect(signals.merchantTrustTier).toBe("standard");
    expect(signals.merchantComplaintRate30d).toBeNull();
    expect(signals.merchantTrusted).toBe(0);
    expect(codes(signals)).not.toContain("RC_MERCHANT_REPUTATION");
  });

  it("computes the 30-day complaint rate", () => {
    const signals = deriveTrustSignals(
      input({
        merchant: { id: "m-1", complaintCount30d: 10, txnCount30d: 100 },
      }),
    );
    expect(signals.merchantComplaintRate30d).toBeCloseTo(0.1);
    expect(codes(signals)).toContain("RC_MERCHANT_REPUTATION");
  });

  it("does not flag complaints below the threshold", () => {
    const signals = deriveTrustSignals(
      input({
        merchant: { id: "m-1", complaintCount30d: 4, txnCount30d: 100 },
      }),
    );
    expect(signals.merchantComplaintRate30d).toBeCloseTo(0.04);
    expect(signals.merchantComplaintRate30d!).toBeLessThan(MERCHANT_COMPLAINT_RATE_THRESHOLD);
    expect(codes(signals)).not.toContain("RC_MERCHANT_REPUTATION");
  });

  it("returns a null complaint rate without 30-day transaction volume", () => {
    const zeroVolume = deriveTrustSignals(
      input({ merchant: { id: "m-1", complaintCount30d: 1, txnCount30d: 0 } }),
    );
    expect(zeroVolume.merchantComplaintRate30d).toBeNull();
    expect(codes(zeroVolume)).not.toContain("RC_MERCHANT_REPUTATION");

    const missingVolume = deriveTrustSignals(
      input({ merchant: { id: "m-1", complaintCount30d: 1 } }),
    );
    expect(missingVolume.merchantComplaintRate30d).toBeNull();
    expect(codes(missingVolume)).not.toContain("RC_MERCHANT_REPUTATION");
  });

  it("reports a zero rate for an active merchant without complaints", () => {
    const signals = deriveTrustSignals(
      input({ merchant: { id: "m-1", complaintCount30d: 0, txnCount30d: 50 } }),
    );
    expect(signals.merchantComplaintRate30d).toBe(0);
    expect(codes(signals)).not.toContain("RC_MERCHANT_REPUTATION");
  });

  it("flags high_risk tier but not watch tier", () => {
    const watch = deriveTrustSignals(input({ merchant: { id: "m-1", trustTier: "watch" } }));
    expect(watch.merchantTrustTier).toBe("watch");
    expect(codes(watch)).not.toContain("RC_MERCHANT_REPUTATION");

    const highRisk = deriveTrustSignals(input({ merchant: { id: "m-1", trustTier: "high_risk" } }));
    expect(highRisk.merchantTrustTier).toBe("high_risk");
    expect(codes(highRisk)).toContain("RC_MERCHANT_REPUTATION");
  });

  it("emits the trusted merchant code as an informational signal", () => {
    const signals = deriveTrustSignals(
      input({ merchant: { id: "m-1", trustTier: "trusted", trusted: true } }),
    );
    expect(signals.merchantTrusted).toBe(1);
    const trusted = trustReasonCodes(signals).find(
      (reason) => reason.code === "RC_TRUSTED_MERCHANT",
    );
    expect(trusted?.source).toBe("signal");
    expect(codes(signals)).not.toContain("RC_MERCHANT_REPUTATION");
  });

  it("throws on an unknown tier", () => {
    expect(() =>
      deriveTrustSignals(
        input({ merchant: { id: "m-1", trustTier: "platinum" as MerchantTrustTier } }),
      ),
    ).toThrow(/trust tier/);
  });
});

describe("identifier hashing", () => {
  it("matches a known sha256 vector", () => {
    expect(hashTrustIdentifier("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("is stable across calls and distinct across identifiers", () => {
    const first = deriveTrustSignals(
      input({ device: { bindingId: "device-1", boundAt: daysAgo(1) } }),
    );
    const second = deriveTrustSignals(
      input({ device: { bindingId: "device-1", boundAt: daysAgo(9) } }),
    );
    const other = deriveTrustSignals(
      input({ device: { bindingId: "device-2", boundAt: daysAgo(1) } }),
    );
    expect(first.deviceBindingIdHash).toBe(second.deviceBindingIdHash);
    expect(first.deviceBindingIdHash).not.toBe(other.deviceBindingIdHash);
    expect(first.deviceBindingIdHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("never emits raw identifiers", () => {
    const signals = deriveTrustSignals(
      input({
        device: {
          bindingId: "device-secret-123",
          boundAt: daysAgo(1),
          integrity: { attested: false, emulator: true, rooted: false, hookDetected: true },
        },
        simChangedAt: daysAgo(1),
        beneficiary: {
          id: "beneficiary-secret-456",
          firstSeenAt: daysAgo(1),
          txnCount: 4,
          confirmedFraudCount: 1,
        },
        merchant: { id: "merchant-secret-789", complaintCount30d: 9, txnCount30d: 10 },
      }),
    );
    const serialized = JSON.stringify(signals);
    expect(serialized).not.toContain("device-secret-123");
    expect(serialized).not.toContain("beneficiary-secret-456");
    expect(serialized).not.toContain("merchant-secret-789");

    const reasons = JSON.stringify(trustReasonCodes(signals));
    expect(reasons).not.toContain("device-secret-123");
    expect(reasons).not.toContain("beneficiary-secret-456");
    expect(reasons).not.toContain("merchant-secret-789");
  });
});

describe("trustReasonCodes", () => {
  it("emits no codes for a clean, established profile", () => {
    const signals = deriveTrustSignals(
      input({
        device: {
          bindingId: "dev-1",
          boundAt: daysAgo(30),
          integrity: { attested: true, emulator: false, rooted: false, hookDetected: false },
        },
        simChangedAt: daysAgo(100),
        beneficiary: { id: "b-1", firstSeenAt: daysAgo(30), txnCount: 12 },
        merchant: { id: "m-1", complaintCount30d: 0, txnCount30d: 50 },
      }),
    );
    expect(trustReasonCodes(signals)).toEqual([]);
  });

  it("emits every risk code for a high-risk profile", () => {
    const signals = deriveTrustSignals(
      input({
        device: {
          integrity: { attested: false, emulator: true, rooted: true, hookDetected: false },
        },
        simChangedAt: daysAgo(1),
        beneficiary: { id: "b-1", firstSeenAt: daysAgo(2), txnCount: 3 },
        merchant: { id: "m-1", trustTier: "high_risk", complaintCount30d: 5, txnCount30d: 20 },
      }),
    );
    const emitted = codes(signals);
    expect(emitted).toEqual(
      expect.arrayContaining([
        "RC_YOUNG_BENEFICIARY",
        "RC_SIM_CHANGED",
        "RC_DEVICE_UNBOUND",
        "RC_DEVICE_INTEGRITY",
        "RC_MERCHANT_REPUTATION",
      ]),
    );
    expect(emitted).not.toContain("RC_NEW_BENEFICIARY");
    expect(emitted).not.toContain("RC_TRUSTED_MERCHANT");
  });

  it("keeps payer-facing details free of windows, rates and thresholds", () => {
    const highRisk = deriveTrustSignals(
      input({
        device: {
          integrity: { attested: false, emulator: true, rooted: true, hookDetected: true },
        },
        simChangedAt: daysAgo(1),
        beneficiary: {
          id: "b-1",
          firstSeenAt: daysAgo(2),
          txnCount: 3,
          confirmedFraudCount: 2,
        },
        merchant: {
          id: "m-1",
          trustTier: "high_risk",
          complaintCount30d: 5,
          txnCount30d: 20,
          trusted: true,
        },
      }),
    );
    const newBeneficiary = deriveTrustSignals(input({ beneficiary: { id: "b-2" } }));

    const reasons = [...trustReasonCodes(highRisk), ...trustReasonCodes(newBeneficiary)];
    expect(reasons.map((reason) => reason.code)).toEqual(
      expect.arrayContaining([
        "RC_NEW_BENEFICIARY",
        "RC_YOUNG_BENEFICIARY",
        "RC_SIM_CHANGED",
        "RC_DEVICE_UNBOUND",
        "RC_DEVICE_INTEGRITY",
        "RC_MERCHANT_REPUTATION",
        "RC_TRUSTED_MERCHANT",
      ]),
    );
    for (const reason of reasons) {
      expect(reason.detail).not.toMatch(/\d/);
      expect(reason.detail).not.toMatch(/%|\bday|\bwindow|\brate|\bthreshold|\btier|percent/i);
    }
  });
});

describe("trusted beneficiary list", () => {
  it("marks a contact-listed counterparty as trusted and explains it", () => {
    const signals = deriveTrustSignals(
      input({ beneficiary: { id: "ben-1", firstSeenAt: daysAgo(30), txnCount: 4, trusted: true } }),
    );
    expect(signals.beneficiaryTrusted).toBe(1);
    const trusted = trustReasonCodes(signals).find(
      (reason) => reason.code === "RC_TRUSTED_BENEFICIARY",
    );
    expect(trusted?.source).toBe("signal");
  });

  it("defaults to untrusted when the contact flag is absent", () => {
    const signals = deriveTrustSignals(
      input({ beneficiary: { id: "ben-1", firstSeenAt: daysAgo(30), txnCount: 4 } }),
    );
    expect(signals.beneficiaryTrusted).toBe(0);
    expect(codes(signals)).not.toContain("RC_TRUSTED_BENEFICIARY");
  });
});

describe("measured merchant trust tier", () => {
  it("derives the tier from complaints over transaction volume", async () => {
    const { merchantTrustTier } = await import("../src/risk/fraud/trust-loader");
    expect(merchantTrustTier({ status: "active", complaints: 0, transactions: 50 })).toBe(
      "trusted",
    );
    expect(merchantTrustTier({ status: "active", complaints: 2, transactions: 40 })).toBe("watch");
    expect(merchantTrustTier({ status: "active", complaints: 5, transactions: 40 })).toBe(
      "high_risk",
    );
    // No volume but complaints is not "zero risk".
    expect(merchantTrustTier({ status: "active", complaints: 1, transactions: 0 })).toBe(
      "high_risk",
    );
    expect(merchantTrustTier({ status: "suspended", complaints: 0, transactions: 50 })).toBe(
      "high_risk",
    );
    expect(merchantTrustTier({ status: "pending", complaints: 0, transactions: 50 })).toBe(
      "standard",
    );
  });
});
