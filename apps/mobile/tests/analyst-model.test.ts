import { describe, expect, it } from "bun:test";
import {
  analystActionAvailability,
  analystOutcomeKey,
  dispositionKey,
  formatAnalystAmount,
  formatAnalystRate,
  formatAnalystScore,
  formatAnalystThresholds,
  formatAnalystTime,
  parseReasonCodes,
  queueActionKey,
  queueDecisionKey,
  queueStatusKey,
} from "../src/features/admin-risk/analyst-model";

describe("Analyst queue model", () => {
  it("formats amounts only when both amount and currency exist", () => {
    expect(formatAnalystAmount(null, "DZD", "en")).toBeNull();
    expect(formatAnalystAmount(12345, null, "en")).toBeNull();
    expect(formatAnalystAmount(12345, "DZD", "en")).toContain("123.45");
  });

  it("formats times, scores, rates and thresholds", () => {
    expect(formatAnalystTime(null, "en")).toBe("—");
    expect(formatAnalystTime("not-a-date", "en")).toBe("not-a-date");
    expect(formatAnalystScore(null)).toBe("—");
    expect(formatAnalystScore(0.123456)).toBe("0.1235");
    expect(formatAnalystRate(null)).toBe("—");
    expect(formatAnalystRate(0.734)).toBe("73.4%");
    expect(formatAnalystThresholds(null, 0.5)).toBeNull();
    expect(formatAnalystThresholds(0.163, 0.248)).toBe("0.163 / 0.248");
  });

  it("maps queue statuses to translation keys with a pending fallback", () => {
    expect(queueStatusKey("pending")).toBe("analystQueue.status.pending");
    expect(queueStatusKey("in_review")).toBe("analystQueue.status.in_review");
    expect(queueStatusKey("decided")).toBe("analystQueue.status.decided");
    expect(queueStatusKey("escalated")).toBe("analystQueue.status.escalated");
    expect(queueStatusKey("expired")).toBe("analystQueue.status.expired");
    expect(queueStatusKey("unknown")).toBe("analystQueue.status.pending");
  });

  it("maps decisions, dispositions and actions to translation keys", () => {
    expect(queueDecisionKey("approve")).toBe("analystQueue.decision.approve");
    expect(queueDecisionKey("review")).toBe("analystQueue.decision.review");
    expect(queueDecisionKey("block")).toBe("analystQueue.decision.block");
    expect(queueDecisionKey("other")).toBe("analystQueue.decision.approve");
    expect(dispositionKey("confirmed_fraud")).toBe("analystQueue.disposition.confirmed_fraud");
    expect(dispositionKey("legitimate")).toBe("analystQueue.disposition.legitimate");
    expect(dispositionKey("escalated")).toBe("analystQueue.disposition.escalated");
    expect(queueActionKey("set_disposition")).toBe("analystQueue.action.set_disposition");
    expect(queueActionKey("reopen")).toBe("analystQueue.action.reopen");
    expect(queueActionKey("other")).toBe("analystQueue.action.import");
  });

  it("derives the outcome label from the human label and simulated source", () => {
    expect(analystOutcomeKey({ dispositionSource: "simulated", finalLabel: 1 })).toBe(
      "analystQueue.outcomeLabel.simulated",
    );
    expect(analystOutcomeKey({ dispositionSource: "analyst", finalLabel: 1 })).toBe(
      "analystQueue.outcomeLabel.confirmed",
    );
    expect(analystOutcomeKey({ dispositionSource: "analyst", finalLabel: 0 })).toBe(
      "analystQueue.outcomeLabel.legitimate",
    );
    expect(analystOutcomeKey({ dispositionSource: null, finalLabel: null })).toBe(
      "analystQueue.outcomeLabel.open",
    );
  });

  it("only exposes lifecycle actions the service accepts for each status", () => {
    expect(analystActionAvailability("pending")).toEqual({
      claim: true,
      release: false,
      decide: false,
      escalate: false,
      reopen: false,
    });
    expect(analystActionAvailability("in_review")).toEqual({
      claim: false,
      release: true,
      decide: true,
      escalate: true,
      reopen: false,
    });
    for (const status of ["decided", "escalated", "expired"]) {
      expect(analystActionAvailability(status)).toEqual({
        claim: false,
        release: false,
        decide: false,
        escalate: false,
        reopen: true,
      });
    }
    expect(analystActionAvailability("unknown")).toEqual({
      claim: false,
      release: false,
      decide: false,
      escalate: false,
      reopen: false,
    });
  });

  it("parses comma-separated reason codes into unique values", () => {
    expect(parseReasonCodes("  ")).toBeUndefined();
    expect(parseReasonCodes("RC_A, RC_B ,, RC_A")).toEqual(["RC_A", "RC_B"]);
  });
});
