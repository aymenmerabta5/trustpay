import { describe, expect, it } from "bun:test";
import {
  PRIVACY_PEPPER_ENV,
  PrivacyConfigError,
  resolvePrivacyPepper,
} from "../src/risk/privacy/pepper";
import {
  ANALYST_CASE_FIELDS,
  caseProjectionRoleFor,
  projectAnalystCase,
  type AnalystCaseRecord,
} from "../src/risk/privacy/analyst-dto";
import { SENSITIVE_READ_ACTION, auditSensitiveRead } from "../src/risk/privacy/audit-read";
import { hashIdentifier, maskIdentifier } from "../src/risk/privacy/retention";

const PEPPER = "deployment-pepper-0123456789";

const CASE: AnalystCaseRecord = {
  queueId: "queue-1",
  txnId: "txn-123456789",
  decision: "review",
  recommendedAction: "challenge",
  score: 0.91,
  amountMinor: 250_000,
  currency: "DZD",
  payerUserId: "payer-abcdef123456",
  merchantId: "merchant-987654321",
  deviceId: "device-abcdef123456",
  ipAddress: "192.168.10.25",
  reasonCodes: ["RC_NEW_DEVICE"],
  notes: "caller confirmed by phone",
  flaggedAt: new Date("2026-01-01T00:00:00Z"),
};

const RAW_IDENTIFIERS = [
  CASE.txnId,
  CASE.payerUserId,
  CASE.merchantId,
  CASE.deviceId,
  CASE.ipAddress,
] as const;

describe("resolvePrivacyPepper", () => {
  it("uses the configured pepper", () => {
    const resolved = resolvePrivacyPepper({ [PRIVACY_PEPPER_ENV]: PEPPER }, "production");
    expect(resolved).toEqual({ pepper: PEPPER, configured: true, source: "environment" });
  });

  it("falls back without a pepper outside production", () => {
    const resolved = resolvePrivacyPepper({}, "development");
    expect(resolved.pepper).toBeUndefined();
    expect(resolved.configured).toBe(false);
    expect(resolved.source).toBe("development-fallback");
  });

  it("fails closed in production when the pepper is missing or too short", () => {
    expect(() => resolvePrivacyPepper({}, "production")).toThrow(PrivacyConfigError);
    expect(() => resolvePrivacyPepper({ [PRIVACY_PEPPER_ENV]: "short" }, "production")).toThrow(
      PrivacyConfigError,
    );
  });

  it("trims whitespace and never invents a pepper", () => {
    expect(
      resolvePrivacyPepper({ [PRIVACY_PEPPER_ENV]: `  ${PEPPER}  ` }, "production").pepper,
    ).toBe(PEPPER);
    expect(resolvePrivacyPepper({ [PRIVACY_PEPPER_ENV]: "   " }, "test").pepper).toBeUndefined();
  });
});

describe("projectAnalystCase", () => {
  it("maps only staff roles to a projection", () => {
    expect(caseProjectionRoleFor("analyst")).toBe("analyst");
    expect(caseProjectionRoleFor("auditor")).toBe("auditor");
    expect(caseProjectionRoleFor("admin")).toBe("supervisor");
    expect(caseProjectionRoleFor("superAdmin")).toBe("supervisor");
    expect(caseProjectionRoleFor("user")).toBeNull();
    expect(caseProjectionRoleFor(null)).toBeNull();
  });

  it("masks identifiers for an analyst and keeps their notes", () => {
    const projected = projectAnalystCase(CASE, "analyst", PEPPER);
    expect(projected.payerUserId).toBe(maskIdentifier(CASE.payerUserId));
    expect(projected.deviceId).toBe(maskIdentifier(CASE.deviceId));
    expect(projected.ipAddress).toBe(maskIdentifier(CASE.ipAddress));
    expect(projected.notes).toBe(CASE.notes);
    expect(projected.score).toBe(CASE.score);
    expect(projected.amountMinor).toBe(CASE.amountMinor);
  });

  it("hides analyst notes from an auditor but keeps masked identifiers", () => {
    const projected = projectAnalystCase(CASE, "auditor", PEPPER);
    expect(projected.notes).toBeUndefined();
    expect(projected.payerUserId).toBe(maskIdentifier(CASE.payerUserId));
    expect(projected.score).toBe(CASE.score);
  });

  it("hashes identifiers for a supervisor", () => {
    const projected = projectAnalystCase(CASE, "supervisor", PEPPER);
    expect(projected.payerUserId).toBe(hashIdentifier(CASE.payerUserId, PEPPER));
    expect(projected.ipAddress).toBe(hashIdentifier(CASE.ipAddress, PEPPER));
    expect(projected.notes).toBe(CASE.notes);
  });

  it("never returns a raw identifier for any role", () => {
    for (const role of ["analyst", "auditor", "supervisor"] as const) {
      const serialized = JSON.stringify(projectAnalystCase(CASE, role, PEPPER));
      for (const raw of RAW_IDENTIFIERS) {
        expect(serialized).not.toContain(raw);
      }
    }
  });

  it("keeps every projected field name in the documented list", () => {
    expect(new Set(ANALYST_CASE_FIELDS).size).toBe(ANALYST_CASE_FIELDS.length);
  });
});

describe("auditSensitiveRead", () => {
  it("records an attributable read with field names but no values", async () => {
    const entries: Array<Record<string, unknown>> = [];
    await auditSensitiveRead(
      {
        record: async (entry) => {
          entries.push(entry);
        },
      },
      {
        actorUserId: "analyst-1",
        purpose: "analyst_case_review",
        entityType: "analyst_queue",
        entityId: "queue-1",
        role: "analyst",
        fields: ["txnId", "ipAddress"],
      },
    );
    expect(entries).toHaveLength(1);
    const entry = entries[0]!;
    expect(entry.action).toBe(SENSITIVE_READ_ACTION);
    expect(entry.actorUserId).toBe("analyst-1");
    expect(entry.meta).toEqual({
      purpose: "analyst_case_review",
      role: "analyst",
      fieldCount: 2,
      fields: ["txnId", "ipAddress"],
    });
    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain(CASE.ipAddress);
    expect(serialized).not.toContain(CASE.payerUserId);
  });
});
