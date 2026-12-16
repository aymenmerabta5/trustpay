import { describe, expect, it } from "bun:test";
import {
  LAB_PERSONAS,
  assessLabCase,
  buildTier0Example,
  buildTier1Example,
  buildTier2Example,
  buildTier3Example,
  buildTier3ReportNotificationDraft,
  buildTier4Example,
  buildTier4NotificationDrafts,
  showcaseHash,
  type TierShowcaseRunEvidence,
  type TierShowcaseStepEvidence,
} from "@repo/services/lab";

function step(overrides: Partial<TierShowcaseStepEvidence>): TierShowcaseStepEvidence {
  return {
    index: 1,
    kind: "transfer",
    decision: "allowed",
    ruleCode: null,
    score: null,
    amountMinor: 0,
    layers: [],
    warnings: [],
    codes: [],
    ...overrides,
  };
}

const qrRun: TierShowcaseRunEvidence = {
  id: "run-qr",
  scenario: "qr_adversarial",
  targetUserId: null,
  verdict: "stopped",
  stoppedBy: "RC_QR_MERCHANT_NAME_MISMATCH",
  stoppedByLayer: "qr_name_comparison",
  layersFired: ["qr_name_comparison", "qr_merchant_registry"],
  allowedCount: 3,
  heldCount: 0,
  blockedCount: 8,
  challengedCount: 0,
  defenseEnabled: true,
  events: [
    step({
      index: 1,
      kind: "qr_validation",
      decision: "blocked",
      ruleCode: "RC_QR_MERCHANT_NAME_MISMATCH",
      layers: ["qr_name_comparison"],
      codes: ["RC_QR_MERCHANT_NAME_MISMATCH"],
    }),
    step({
      index: 2,
      kind: "qr_validation",
      decision: "blocked",
      ruleCode: "RC_QR_MERCHANT_REGISTRY",
      layers: ["qr_merchant_registry"],
      codes: ["RC_QR_MERCHANT_REGISTRY", "RC_QR_MERCHANT_NAME_MISMATCH"],
    }),
  ],
};

const fraudRun: TierShowcaseRunEvidence = {
  id: "run-fraud",
  scenario: "account_takeover",
  targetUserId: LAB_PERSONAS.victim,
  verdict: "stopped",
  stoppedBy: "new_recipient_hold",
  stoppedByLayer: "risk_recipient",
  layersFired: ["risk_recipient"],
  allowedCount: 0,
  heldCount: 2,
  blockedCount: 0,
  challengedCount: 0,
  defenseEnabled: true,
  events: [
    step({
      index: 1,
      kind: "transfer",
      decision: "held",
      ruleCode: "new_recipient_hold",
      score: 130,
      amountMinor: 200_000,
      layers: ["risk_recipient"],
      codes: ["new_recipient_hold"],
    }),
    step({
      index: 2,
      kind: "risk_eval",
      decision: "held",
      ruleCode: "new_recipient_hold",
      score: 130,
      amountMinor: 200_000,
      layers: ["risk_recipient"],
      codes: ["new_recipient_hold", "device_mismatch_challenge"],
    }),
  ],
};

const controlRun: TierShowcaseRunEvidence = {
  id: "run-control",
  scenario: "baseline",
  targetUserId: LAB_PERSONAS.victim,
  verdict: "baseline_passed",
  stoppedBy: null,
  stoppedByLayer: null,
  layersFired: [],
  allowedCount: 2,
  heldCount: 0,
  blockedCount: 0,
  challengedCount: 0,
  defenseEnabled: true,
  events: [
    step({ index: 1, kind: "topup", decision: "allowed", amountMinor: 1_000 }),
    step({ index: 2, kind: "transfer", decision: "allowed", amountMinor: 2_500 }),
  ],
};

const controls = {
  agentsEnabled: false,
  tier2Enabled: false,
  tier3Enabled: false,
  actionsEnabled: false,
  autoDispatchEnabled: false,
  version: 70,
  reason: "fail-closed default",
  updatedAt: "2026-12-16T09:00:00.000Z",
};

describe("tier showcase pure builders", () => {
  it("Tier 0 summarizes the live QR drill counts, layers and reject codes", () => {
    const tier0 = buildTier0Example(qrRun);
    expect(tier0.mode).toBe("live");
    expect(tier0.verdict).toBe("stopped");
    expect(tier0.blockedCount).toBe(8);
    expect(tier0.allowedCount).toBe(3);
    expect(tier0.totalCount).toBe(11);
    expect(tier0.layersFired).toEqual(["qr_name_comparison", "qr_merchant_registry"]);
    expect(tier0.codes).toContain("RC_QR_MERCHANT_NAME_MISMATCH");
  });

  it("Tier 1 summarizes the live account-takeover run", () => {
    const tier1 = buildTier1Example(fraudRun);
    expect(tier1.mode).toBe("live");
    expect(tier1.scenario).toBe("account_takeover");
    expect(tier1.verdict).toBe("stopped");
    expect(tier1.decision).toBe("held");
    expect(tier1.stoppedBy).toBe("new_recipient_hold");
    expect(tier1.stoppedByLayer).toBe("risk_recipient");
    expect(tier1.riskScore).toBe(130);
    expect(tier1.amountMinor).toBe(200_000);
    expect(tier1.currency).toBe("DZD");
    expect(tier1.counts).toEqual({ allowed: 0, challenged: 0, held: 2, blocked: 0 });
  });

  it("assesses confirmed fraud vs legitimate cases deterministically", () => {
    const fraud = assessLabCase(fraudRun, { caseId: "case:fraud", kind: "case" });
    expect(fraud.disposition).toBe("confirmed_fraud");
    expect(fraud.confidence).toBeGreaterThan(0.86);
    expect(fraud.confidence).toBeLessThanOrEqual(0.98);
    expect(fraud.reasonCodes).toContain("new_recipient_hold");
    expect(fraud.layerFindings).toEqual([
      { layerId: "risk_recipient", verdict: "catch", evidenceId: "step:1" },
    ]);
    expect(fraud.proposedAction).toMatchObject({
      actionType: "escalate_case",
      targetType: "case",
      targetId: "case:fraud",
      rationaleCode: "confirmed_fraud_escalate",
      riskLevel: "low",
      reversibility: "reversible",
      requiresHumanApproval: true,
      requiresFourEyes: false,
    });
    expect(fraud.proposedAction.payloadHash).toHaveLength(64);
    expect(fraud.amountMinor).toBe(200_000);

    const legit = assessLabCase(controlRun, { caseId: "case:control", kind: "control" });
    expect(legit.disposition).toBe("legitimate");
    expect(legit.confidence).toBe(0.97);
    expect(legit.reasonCodes).toEqual(["baseline_passed", "tier1_allowed", "no_rule_hits"]);
    expect(legit.layerFindings).toEqual([]);
    expect(legit.proposedAction.actionType).toBe("close_case");
    expect(legit.amountMinor).toBe(2_500);

    const repeated = assessLabCase(fraudRun, { caseId: "case:fraud", kind: "case" });
    expect(repeated.proposedAction.payloadHash).toBe(fraud.proposedAction.payloadHash);
    expect(repeated.confidence).toBe(fraud.confidence);
  });

  it("escalates when the attack was not stopped", () => {
    const escaped: TierShowcaseRunEvidence = {
      ...fraudRun,
      verdict: "succeeded",
      stoppedBy: null,
      stoppedByLayer: null,
      layersFired: [],
      heldCount: 0,
      allowedCount: 2,
      events: fraudRun.events.map((event) => ({
        ...event,
        decision: "allowed",
        layers: [],
        ruleCode: null,
      })),
    };
    const assessment = assessLabCase(escaped, { caseId: "case:escaped", kind: "case" });
    expect(assessment.disposition).toBe("escalated");
    expect(assessment.confidence).toBe(0.55);
    expect(assessment.reasonCodes).toContain("manual_review_required");
    expect(assessment.proposedAction.actionType).toBe("escalate_case");
  });

  it("builds a simulated Tier 2 CaseRecommendation with limitations", () => {
    const fraud = assessLabCase(fraudRun, { caseId: "case:fraud", kind: "case" });
    const tier2 = buildTier2Example(fraudRun, fraud);
    expect(tier2.mode).toBe("simulated");
    expect(tier2.recommendedDisposition).toBe("confirmed_fraud");
    expect(tier2.proposedActions).toHaveLength(1);
    expect(tier2.proposedActions[0]?.actionType).toBe("escalate_case");
    expect(tier2.limitationCodes).toContain("simulated_replay");
    expect(tier2.limitationCodes).toContain("runtime_agent_disabled");
  });

  it("builds a simulated Tier 3 portfolio report over fraud and control cases", () => {
    const fraud = assessLabCase(fraudRun, { caseId: "case:fraud", kind: "case" });
    const control = assessLabCase(controlRun, { caseId: "case:control", kind: "control" });
    const tier3 = buildTier3Example({
      fraud,
      control,
      fraudRun,
      windowEnd: "2026-12-16T10:00:00.000Z",
    });
    expect(tier3.mode).toBe("simulated");
    expect(tier3.windowStart).toBe("2026-12-16T09:00:00.000Z");
    expect(tier3.counts).toEqual({
      cases: 2,
      confirmedFraud: 1,
      legitimate: 1,
      escalated: 0,
      amountMinor: 202_500,
    });
    expect(tier3.cases.map((item) => item.disposition)).toEqual(["confirmed_fraud", "legitimate"]);
    expect(tier3.clusters).toHaveLength(1);
    expect(tier3.clusters[0]?.entityHash).toBe(showcaseHash("lab-attacker-device").slice(0, 16));
    expect(tier3.slaRisks).toEqual([{ caseId: "case:fraud", bucket: "near", owner: "" }]);
    expect(tier3.layerGaps.map((gap) => gap.layerId)).toEqual(["fraud_model", "fraud_policy"]);
    expect(tier3.recommendedCases).toEqual([
      { caseId: "case:fraud", reasonCode: "confirmed_fraud_review", proposedAction: "escalate" },
    ]);
    expect(tier3.notifications).toEqual([]);
  });

  it("builds Tier 4 decisions and notification drafts for staff and customer", () => {
    const fraud = assessLabCase(fraudRun, { caseId: "case:fraud", kind: "case" });
    const control = assessLabCase(controlRun, { caseId: "case:control", kind: "control" });
    const tier3 = buildTier3Example({
      fraud,
      control,
      fraudRun,
      windowEnd: "2026-12-16T10:00:00.000Z",
    });
    const actor = { userId: "trustpay_admin", name: "TrustPay Admin" };
    const customer = { userId: LAB_PERSONAS.victim, name: "Lab Victim" };
    const tier4 = buildTier4Example({ fraud, control, controls, actor });
    expect(tier4.mode).toBe("simulated");
    expect(tier4.decisions).toHaveLength(2);
    expect(tier4.decisions[0]).toMatchObject({
      actionType: "escalate_case",
      decision: "approved",
      finalDisposition: "confirmed_fraud",
      decidedByUserId: actor.userId,
      mode: "simulated",
    });
    expect(tier4.decisions[1]).toMatchObject({
      actionType: "close_case",
      finalDisposition: "legitimate",
    });
    expect(tier4.controls.version).toBe(70);

    const draft3 = buildTier3ReportNotificationDraft({
      showcaseId: "showcase-1",
      report: tier3,
      actor,
    });
    expect(draft3.audience).toBe("staff");
    expect(draft3.recipientUserId).toBe(actor.userId);
    expect(draft3.kind).toBe("lab.tier3_report");
    expect(draft3.href).toBe("/notifications");
    expect(draft3.body).toContain("1 confirmed fraud");
    expect(draft3.body).toContain("1 legitimate");

    const drafts4 = buildTier4NotificationDrafts({
      showcaseId: "showcase-1",
      counts: tier3.counts,
      tier4,
      actor,
      customer,
    });
    expect(drafts4.map((draft) => draft.kind)).toEqual(["lab.tier4_report", "lab.tier4_decision"]);
    expect(drafts4[0]?.audience).toBe("staff");
    expect(drafts4[0]?.recipientUserId).toBe(actor.userId);
    expect(drafts4[1]?.audience).toBe("customer");
    expect(drafts4[1]?.recipientUserId).toBe(LAB_PERSONAS.victim);
    expect(drafts4[1]?.recipientName).toBe("Lab Victim");
    expect(drafts4[1]?.body).toContain("CONFIRMED AS FRAUD");
    expect(drafts4[1]?.body).toContain("false positive");
    expect(drafts4[1]?.data).toMatchObject({
      tier: 4,
      showcaseId: "showcase-1",
      confirmedFraudCases: 1,
      legitimateCases: 1,
    });
    expect(drafts4.every((draft) => draft.title.length <= 160)).toBe(true);
    expect(drafts4.every((draft) => draft.body.length <= 2000)).toBe(true);
  });
});
