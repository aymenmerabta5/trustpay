import { describe, expect, it } from "bun:test";
import {
  dispositionKey,
  parseReasonCodes,
  queueActionKey,
  queueDecisionKey,
  queueStatusKey,
  scorerDecisionKey,
} from "../src/features/admin-risk/model";
import {
  analystDispositionFormSchema,
  qrPaymentFormSchema,
} from "../src/features/admin-risk/schema";
import { translateAdminNative } from "../src/features/admin-users/messages";

const label = (key: string): string => key;

describe("analyst queue and scorer model helpers", () => {
  it("maps queue, disposition and action enums to console message keys", () => {
    expect(queueStatusKey("in_review")).toBe("queue.status.in_review");
    expect(queueStatusKey("decided")).toBe("queue.status.decided");
    expect(queueStatusKey("unexpected")).toBe("queue.status.pending");
    expect(queueDecisionKey("review")).toBe("queue.decision.review");
    expect(queueDecisionKey("block")).toBe("queue.decision.block");
    expect(dispositionKey("confirmed_fraud")).toBe("queue.disposition.confirmed_fraud");
    expect(dispositionKey("legitimate")).toBe("queue.disposition.legitimate");
    expect(queueActionKey("set_disposition")).toBe("queue.action.set_disposition");
    expect(queueActionKey("override")).toBe("queue.action.override");
    expect(scorerDecisionKey("block")).toBe("scorer.decision.block");
    expect(scorerDecisionKey("review")).toBe("scorer.decision.review");
  });

  it("parses comma-separated reason codes without empty entries", () => {
    expect(parseReasonCodes(" RC_A, ,RC_B , ")).toEqual(["RC_A", "RC_B"]);
    expect(parseReasonCodes("   ")).toBeUndefined();
  });
});

describe("admin console validation", () => {
  it("rejects malformed amounts and non-integer counts", () => {
    const schema = qrPaymentFormSchema(label);
    const valid = {
      channel: "mobile",
      amountDzd: "2500.50",
      merchantWilaya: "Alger",
      payerHomeWilaya: "Alger",
      ipWilaya: "Alger",
      deviceOs: "android",
      deviceAgeDays: "400",
      failedPins1h: "0",
      payerTxnCount1h: "1",
      deviceTxnCount1h: "1",
      merchantTxnCount1h: "3",
    };
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, amountDzd: "12.345" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, amountDzd: "-5" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, failedPins1h: "1.5" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, merchantWilaya: "  " }).success).toBe(false);
  });

  it("accepts only the three review dispositions", () => {
    const schema = analystDispositionFormSchema();
    const valid = {
      disposition: "legitimate",
      reasonCodes: "RC_NEW_DEVICE",
      notes: "",
      simulated: false,
    };
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, disposition: "maybe" }).success).toBe(false);
  });
});

describe("fraud console translations", () => {
  it("resolves the new console keys in every locale", () => {
    const keys = [
      "console.tabs.alerts",
      "console.tabs.scorer",
      "console.tabs.queue",
      "console.tabs.metrics",
      "queue.disposition.confirmed_fraud",
      "queue.action.set_disposition",
      "scorer.deviceOsValues.feature_phone",
      "fraudMetrics.benchmarkTitle",
    ] as const;
    for (const locale of ["en", "fr", "ar"] as const) {
      for (const key of keys) {
        expect(translateAdminNative(locale, key)).not.toBe(key);
      }
    }
  });
});
