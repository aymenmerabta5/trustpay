import { describe, expect, it } from "bun:test";
import {
  RETENTION_POLICY,
  canRetain,
  hashIdentifier,
  maskIdentifier,
  redactForRole,
  type DataCategory,
  type RedactionRole,
} from "../src/risk/privacy/retention";

const CATEGORIES: DataCategory[] = [
  "identifier",
  "payment",
  "device",
  "decision",
  "label",
  "audit",
];

describe("hashIdentifier", () => {
  it("is stable and returns a 64-character hex digest", () => {
    const first = hashIdentifier("customer@example.dz");
    const second = hashIdentifier("customer@example.dz");

    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes when a pepper is supplied and is stable per pepper", () => {
    const raw = "customer@example.dz";
    const unpeppered = hashIdentifier(raw);
    const peppered = hashIdentifier(raw, "deployment-pepper");

    expect(peppered).not.toBe(unpeppered);
    expect(hashIdentifier(raw, "deployment-pepper")).toBe(peppered);
    expect(hashIdentifier(raw, "another-pepper")).not.toBe(peppered);
  });

  it("treats an empty pepper as no pepper", () => {
    expect(hashIdentifier("payer-1", "")).toBe(hashIdentifier("payer-1"));
  });

  it("does not collide for different identifiers", () => {
    expect(hashIdentifier("payer-1")).not.toBe(hashIdentifier("payer-2"));
  });
});

describe("canRetain", () => {
  for (const category of CATEGORIES) {
    it(`${category}: retains exactly at the limit and drops one day later`, () => {
      const limit = RETENTION_POLICY[category].retentionDays;

      expect(limit).toBeGreaterThan(0);
      expect(canRetain(category, 0)).toBe(true);
      expect(canRetain(category, limit - 1)).toBe(true);
      expect(canRetain(category, limit)).toBe(true);
      expect(canRetain(category, limit + 1)).toBe(false);
    });
  }

  it("rejects negative or non-finite ages", () => {
    expect(canRetain("audit", -1)).toBe(false);
    expect(canRetain("audit", Number.NaN)).toBe(false);
    expect(canRetain("audit", Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("maskIdentifier", () => {
  it("keeps a short prefix and suffix but hides the middle", () => {
    const masked = maskIdentifier("PAY-123456789");

    expect(masked.startsWith("PAY-")).toBe(true);
    expect(masked.endsWith("789")).toBe(true);
    expect(masked).toContain("***");
    expect(masked).not.toContain("123456");
  });

  it("never returns the original value", () => {
    for (const value of ["a", "abcd", "abcde", "abcdefgh", "aymen@example.dz"]) {
      expect(maskIdentifier(value)).not.toBe(value);
    }
  });

  it("handles empty, blank and short values", () => {
    expect(maskIdentifier("")).toBe("");
    expect(maskIdentifier("   ")).toBe("");
    expect(maskIdentifier("abc")).toBe("***");
    expect(maskIdentifier("abcde")).toBe("a***e");
  });
});

const record = {
  paymentId: "PAY-123456789",
  customerEmail: "aymen@example.dz",
  deviceId: "device-fingerprint-001",
  amount: 12500,
  currency: "DZD",
  decision: "review",
  score: 0.42,
  confidence: 0.91,
  reviewThreshold: 0.8,
  blockThreshold: 0.95,
  modelVersion: "fraud-v3",
  analystNote: "manual review requested",
  internalMemo: "possible collusion",
  createdAt: "2026-12-14T10:00:00Z",
  apiToken: "tok_live_secret",
};

const allFields = Object.keys(record) as (keyof typeof record)[];

function projection(role: RedactionRole): Partial<typeof record> {
  return redactForRole(record, role, allFields);
}

describe("redactForRole", () => {
  it("customer sees the outcome but no identifiers or analyst fields", () => {
    const visible = projection("customer");

    expect(visible.decision).toBe("review");
    expect(visible.amount).toBe(12500);
    expect(visible.currency).toBe("DZD");
    expect(visible.paymentId).toBeUndefined();
    expect(visible.customerEmail).toBeUndefined();
    expect(visible.deviceId).toBeUndefined();
    expect(visible.analystNote).toBeUndefined();
    expect(visible.internalMemo).toBeUndefined();
    expect(visible.apiToken).toBeUndefined();
  });

  it("customer keeps outcome tokens and loses every model-internal token", () => {
    const outcomeRecord = {
      decision: "review",
      action: "hold",
      status: "pending",
      label: "suspicious",
      disposition: "escalated",
      outcome: "review",
      score: 0.42,
      confidence: 0.91,
      reviewThreshold: 0.8,
      blockThreshold: 0.95,
      modelVersion: "fraud-v3",
      version: 7,
    };
    const fields = Object.keys(outcomeRecord) as (keyof typeof outcomeRecord)[];
    const visible = redactForRole(outcomeRecord, "customer", fields);

    expect(visible.decision).toBe("review");
    expect(visible.action).toBe("hold");
    expect(visible.status).toBe("pending");
    expect(visible.label).toBe("suspicious");
    expect(visible.disposition).toBe("escalated");
    expect(visible.outcome).toBe("review");

    for (const hidden of [
      "score",
      "confidence",
      "reviewThreshold",
      "blockThreshold",
      "modelVersion",
      "version",
    ] as const) {
      expect(hidden in visible).toBe(false);
      expect(visible[hidden]).toBeUndefined();
    }
  });

  it("analyst and supervisor keep model-internal fields", () => {
    const fields = [
      "score",
      "confidence",
      "reviewThreshold",
      "blockThreshold",
      "modelVersion",
    ] as const;

    for (const role of ["analyst", "supervisor"] as const) {
      const visible = redactForRole(record, role, fields);
      expect(visible.score).toBe(0.42);
      expect(visible.confidence).toBe(0.91);
      expect(visible.reviewThreshold).toBe(0.8);
      expect(visible.blockThreshold).toBe(0.95);
      expect(visible.modelVersion).toBe("fraud-v3");
    }
  });

  it("auditor sees decisions with identifiers masked, never raw", () => {
    const visible = projection("auditor");

    expect(visible.decision).toBe("review");
    expect(visible.paymentId).toBe(maskIdentifier(record.paymentId));
    expect(visible.customerEmail).toBe(maskIdentifier(record.customerEmail));
    expect(visible.analystNote).toBeUndefined();
    expect(visible.apiToken).toBeUndefined();

    const serialized = JSON.stringify(visible);
    expect(serialized).not.toContain(record.paymentId);
    expect(serialized).not.toContain(record.customerEmail);
    expect(serialized).not.toContain(record.deviceId);
  });

  it("analyst sees operational fields and analyst notes with identifiers masked", () => {
    const visible = projection("analyst");

    expect(visible.amount).toBe(12500);
    expect(visible.score).toBe(0.42);
    expect(visible.analystNote).toBe("manual review requested");
    expect(visible.paymentId).toBe(maskIdentifier(record.paymentId));
    expect(visible.deviceId).toBe(maskIdentifier(record.deviceId));
    expect(visible.apiToken).toBeUndefined();

    expect(JSON.stringify(visible)).not.toContain(record.deviceId);
  });

  it("supervisor sees every non-secret field with identifiers hashed", () => {
    const visible = projection("supervisor");

    expect(visible.amount).toBe(12500);
    expect(visible.analystNote).toBe("manual review requested");
    expect(visible.internalMemo).toBe("possible collusion");
    expect(visible.paymentId).toBe(hashIdentifier(record.paymentId));
    expect(visible.deviceId).toBe(hashIdentifier(record.deviceId));
    expect(visible.customerEmail).toBe(hashIdentifier(record.customerEmail));
    expect(visible.apiToken).toBeUndefined();

    const serialized = JSON.stringify(visible);
    for (const raw of [record.paymentId, record.customerEmail, record.deviceId]) {
      expect(serialized).not.toContain(raw);
    }
  });

  it("only returns the requested fields", () => {
    const visible = redactForRole(record, "supervisor", ["decision", "paymentId"] as const);

    expect(Object.keys(visible).sort()).toEqual(["decision", "paymentId"]);
  });

  it("ignores requested fields that are absent from the record", () => {
    const visible = redactForRole(record, "analyst", [
      "decision",
      "missing" as keyof typeof record,
    ]);

    expect(visible.decision).toBe("review");
    expect("missing" in visible).toBe(false);
  });

  it("reads own properties only and never returns functions", () => {
    const prototypeFields = redactForRole(record, "supervisor", [
      "toString",
      "constructor",
      "hasOwnProperty",
      "paymentId",
    ] as unknown as (keyof typeof record)[]);

    expect(Object.hasOwn(prototypeFields, "toString")).toBe(false);
    expect(Object.hasOwn(prototypeFields, "constructor")).toBe(false);
    expect(Object.hasOwn(prototypeFields, "hasOwnProperty")).toBe(false);
    expect(prototypeFields.paymentId).toBe(hashIdentifier(record.paymentId));

    const withFunctions = {
      handler: () => "nope",
      nested: { fn: () => "nope", ok: "kept" },
      list: [1, () => 2, 3] as unknown[],
    };
    const visible = redactForRole(
      withFunctions,
      "supervisor",
      Object.keys(withFunctions) as (keyof typeof withFunctions)[],
    );

    expect(Object.hasOwn(visible, "handler")).toBe(false);
    expect(visible.nested).toEqual({ ok: "kept" });
    expect(visible.list).toEqual([1, 3]);
    expect(JSON.stringify(visible)).not.toContain("nope");
  });

  it("drops secret-named keys at every depth", () => {
    const nested = {
      metadata: {
        apiToken: "tok_live_secret",
        authorization: "Bearer abc",
        cookie: "session=abc",
        credential: "cred-1",
        password: "p@ss",
        secret: "s",
        key: "k",
        safe: "kept",
        deeper: {
          nestedToken: "nested-secret",
          rows: [{ token: "row-token", ok: 1 }],
        },
      },
    };

    const supervisor = redactForRole(nested, "supervisor", ["metadata"] as const);
    const serialized = JSON.stringify(supervisor);

    for (const secret of [
      "tok_live_secret",
      "Bearer abc",
      "session=abc",
      "cred-1",
      "p@ss",
      "nested-secret",
      "row-token",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(supervisor.metadata).toEqual({
      safe: "kept",
      deeper: { rows: [{ ok: 1 }] },
    });

    for (const role of ["customer", "auditor", "analyst", "supervisor"] as const) {
      const visible = redactForRole(nested, role, ["metadata"] as const);
      expect(JSON.stringify(visible)).not.toContain("tok_live_secret");
    }
  });

  it("passes the caller-supplied pepper to supervisor identifier hashing", () => {
    const fields = ["paymentId", "customerEmail"] as const;

    const first = redactForRole(record, "supervisor", fields, "pepper-one");
    const second = redactForRole(record, "supervisor", fields, "pepper-two");
    const unpeppered = redactForRole(record, "supervisor", fields);

    expect(first.paymentId).toBe(hashIdentifier(record.paymentId, "pepper-one"));
    expect(second.paymentId).toBe(hashIdentifier(record.paymentId, "pepper-two"));
    expect(first.customerEmail).toBe(hashIdentifier(record.customerEmail, "pepper-one"));
    expect(first.paymentId).not.toBe(second.paymentId);
    expect(first.customerEmail).not.toBe(second.customerEmail);
    expect(unpeppered.paymentId).toBe(hashIdentifier(record.paymentId));
  });

  it("resolves the deployment pepper for supervisor hashing when no pepper is passed", () => {
    const fields = ["paymentId", "customerEmail"] as const;
    const previous = process.env.TRUSTPAY_PRIVACY_PEPPER;
    process.env.TRUSTPAY_PRIVACY_PEPPER = "deployment-pepper-0123456789";
    try {
      const projected = redactForRole(record, "supervisor", fields);
      expect(projected.paymentId).toBe(
        hashIdentifier(record.paymentId, "deployment-pepper-0123456789"),
      );
      expect(projected.customerEmail).toBe(
        hashIdentifier(record.customerEmail, "deployment-pepper-0123456789"),
      );
      expect(projected.paymentId).not.toBe(hashIdentifier(record.paymentId));
      // Analyst/auditor projections stay masked: the pepper only affects hashing.
      expect(redactForRole(record, "analyst", fields).paymentId).toBe(
        maskIdentifier(record.paymentId),
      );
    } finally {
      if (previous === undefined) delete process.env.TRUSTPAY_PRIVACY_PEPPER;
      else process.env.TRUSTPAY_PRIVACY_PEPPER = previous;
    }
  });
});
