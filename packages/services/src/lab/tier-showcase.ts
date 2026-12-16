// Pure Tier 0 -> Tier 4 showcase report builders for `/admin/lab`.
//
// No `server-only`, DB, clock or network access: every input is passed in so
// the report math is deterministic and directly `bun test`-able. Tier 0 and
// Tier 1 fields come from real lab runs (QR validator + risk engine). Tier 2
// and Tier 3 replay the production `CaseRecommendation` / `PortfolioReport`
// contracts, and Tier 4 replays the human control plane, because the runtime
// Eve dispatcher is fail-closed in this build. All prose lives in the web
// i18n catalogs; these builders emit codes and structured facts only, except
// for the notification drafts that are stored in the notifications inbox.

import { createHash } from "node:crypto";
import { LAB_CURRENCY, LAB_SYNTHETIC_SIGNALS } from "./pure";

export const TIER_SHOWCASE_VERSION = 1 as const;

export const TIER_SHOWCASE_LIMITATION_CODES = [
  "simulated_replay",
  "runtime_agent_disabled",
  "synthetic_lab_evidence",
] as const;

export type TierShowcaseDisposition = "confirmed_fraud" | "legitimate" | "escalated";
export type TierShowcaseLayerVerdict = "catch" | "warning" | "clear";
export type TierShowcaseEvidenceKind = "assessment" | "queue" | "case" | "rule" | "audit";
export type TierShowcaseRiskLevel = "low" | "medium" | "high";
export type TierShowcaseReversibility = "reversible" | "compensable" | "irreversible";
export type TierShowcaseActionDecision = "approved" | "denied" | "revoked";
export type TierShowcaseAudience = "staff" | "customer";
export type TierShowcaseStepDecision = "allowed" | "challenged" | "held" | "blocked";

export interface TierShowcaseStepEvidence {
  index: number | null;
  kind: string | null;
  decision: TierShowcaseStepDecision | null;
  ruleCode: string | null;
  score: number | null;
  amountMinor: number | null;
  layers: string[];
  warnings: string[];
  codes: string[];
}

export interface TierShowcaseRunEvidence {
  id: string;
  scenario: string;
  targetUserId: string | null;
  verdict: string | null;
  stoppedBy: string | null;
  stoppedByLayer: string | null;
  layersFired: string[];
  allowedCount: number;
  heldCount: number;
  blockedCount: number;
  challengedCount: number;
  defenseEnabled: boolean;
  events: readonly TierShowcaseStepEvidence[];
}

export interface TierShowcaseControlSnapshot {
  agentsEnabled: boolean;
  tier2Enabled: boolean;
  tier3Enabled: boolean;
  actionsEnabled: boolean;
  autoDispatchEnabled: boolean;
  version: number;
  reason: string | null;
  updatedAt: string | null;
}

export interface TierShowcaseActor {
  userId: string;
  name: string | null;
}

export interface TierShowcasePersona {
  userId: string;
  name: string | null;
}

export interface TierShowcaseTier0 {
  tier: 0;
  mode: "live";
  runId: string;
  verdict: string;
  defenseEnabled: boolean;
  blockedCount: number;
  allowedCount: number;
  totalCount: number;
  layersFired: string[];
  codes: string[];
}

export interface TierShowcaseTier1 {
  tier: 1;
  mode: "live";
  runId: string;
  scenario: "account_takeover";
  verdict: string;
  defenseEnabled: boolean;
  decision: TierShowcaseStepDecision | null;
  stoppedBy: string | null;
  stoppedByLayer: string | null;
  layersFired: string[];
  riskScore: number | null;
  amountMinor: number;
  currency: string;
  targetUserId: string | null;
  stepCount: number;
  counts: {
    allowed: number;
    challenged: number;
    held: number;
    blocked: number;
  };
}

export interface TierShowcaseLayerFinding {
  layerId: string;
  verdict: TierShowcaseLayerVerdict;
  evidenceId: string;
}

export interface TierShowcaseEvidenceRef {
  id: string;
  kind: TierShowcaseEvidenceKind;
  reference: string;
}

export interface TierShowcaseProposedAction {
  actionType: string;
  targetType: string;
  targetId: string;
  rationaleCode: string;
  payloadHash: string;
  riskLevel: TierShowcaseRiskLevel;
  reversibility: TierShowcaseReversibility;
  approvalRole: "analyst" | "admin";
  requiresHumanApproval: true;
  requiresFourEyes: boolean;
}

export interface TierShowcaseCaseAssessment {
  caseId: string;
  sourceRunId: string;
  kind: "case" | "control";
  disposition: TierShowcaseDisposition;
  confidence: number;
  reasonCodes: string[];
  layerFindings: TierShowcaseLayerFinding[];
  evidence: TierShowcaseEvidenceRef[];
  proposedAction: TierShowcaseProposedAction;
  amountMinor: number;
  currency: string;
}

export interface TierShowcaseTier2 {
  tier: 2;
  mode: "simulated";
  caseId: string;
  sourceRunId: string;
  recommendedDisposition: TierShowcaseDisposition;
  confidence: number;
  reasonCodes: string[];
  layerFindings: TierShowcaseLayerFinding[];
  evidence: TierShowcaseEvidenceRef[];
  proposedActions: TierShowcaseProposedAction[];
  limitationCodes: string[];
}

export interface TierShowcasePortfolioCase {
  caseId: string;
  sourceRunId: string;
  kind: "case" | "control";
  disposition: TierShowcaseDisposition;
  confidence: number;
  amountMinor: number;
  currency: string;
  reasonCodes: string[];
}

export interface TierShowcasePortfolioCluster {
  entityType: string;
  entityHash: string;
  caseIds: string[];
  risk: TierShowcaseRiskLevel;
}

export interface TierShowcaseSlaRisk {
  caseId: string;
  bucket: "near" | "overdue" | "aged";
  owner: string;
}

export interface TierShowcaseLayerGap {
  layerId: string;
  count: number;
  noteCode: string;
}

export interface TierShowcaseRecommendedCase {
  caseId: string;
  reasonCode: string;
  proposedAction: "escalate" | "assign" | "new_case";
}

export interface TierShowcaseNotificationDraft {
  audience: TierShowcaseAudience;
  recipientUserId: string;
  recipientName: string | null;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  data: Record<string, string | number | boolean | null>;
}

export interface TierShowcaseNotificationRecord extends TierShowcaseNotificationDraft {
  notificationId: string | null;
  delivered: boolean;
  failureCode: string | null;
}

export interface TierShowcaseTier3 {
  tier: 3;
  mode: "simulated";
  windowStart: string;
  windowEnd: string;
  counts: {
    cases: number;
    confirmedFraud: number;
    legitimate: number;
    escalated: number;
    amountMinor: number;
  };
  cases: TierShowcasePortfolioCase[];
  clusters: TierShowcasePortfolioCluster[];
  slaRisks: TierShowcaseSlaRisk[];
  layerGaps: TierShowcaseLayerGap[];
  recommendedCases: TierShowcaseRecommendedCase[];
  limitationCodes: string[];
  notifications: TierShowcaseNotificationRecord[];
}

export interface TierShowcaseTier4Decision {
  actionId: string;
  caseId: string;
  actionType: string;
  decision: TierShowcaseActionDecision;
  decidedByUserId: string;
  decidedByName: string | null;
  reasonCode: string;
  payloadHash: string;
  requiresFourEyes: boolean;
  executed: boolean;
  mode: "simulated";
  finalDisposition: TierShowcaseDisposition;
}

export interface TierShowcaseTier4 {
  tier: 4;
  mode: "simulated";
  decisions: TierShowcaseTier4Decision[];
  controls: TierShowcaseControlSnapshot;
  notifications: TierShowcaseNotificationRecord[];
}

export interface TierShowcaseReport {
  version: typeof TIER_SHOWCASE_VERSION;
  mode: "simulated";
  runs: {
    tier0RunId: string;
    tier1RunId: string;
    controlRunId: string;
  };
  tier0: TierShowcaseTier0;
  tier1: TierShowcaseTier1;
  tier2: TierShowcaseTier2;
  tier3: TierShowcaseTier3;
  tier4: TierShowcaseTier4;
}

export interface TierShowcaseRecord {
  id: string;
  status: string;
  createdAt: Date;
  result: TierShowcaseReport;
}

const DETECTOR_LAYERS = ["fraud_model", "fraud_policy"] as const;
const SHOWCASE_WINDOW_MS = 60 * 60 * 1000;

export function showcaseHash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function pushUnique(target: string[], value: string | null | undefined): void {
  if (value && !target.includes(value)) target.push(value);
}

function maxAmountMinor(
  events: readonly TierShowcaseStepEvidence[],
  predicate: (event: TierShowcaseStepEvidence) => boolean,
): number {
  let max = 0;
  for (const event of events) {
    const amount = event.amountMinor;
    if (predicate(event) && typeof amount === "number" && Number.isFinite(amount) && amount > max) {
      max = amount;
    }
  }
  return max;
}

function gatheredLayers(run: TierShowcaseRunEvidence): string[] {
  const layers: string[] = [];
  for (const layer of run.layersFired) pushUnique(layers, layer);
  if (layers.length > 0) return layers;
  for (const event of run.events) {
    for (const layer of event.layers) pushUnique(layers, layer);
  }
  return layers;
}

function gatheredRuleCodes(run: TierShowcaseRunEvidence): string[] {
  const codes: string[] = [];
  for (const event of run.events) {
    if (event.decision === "allowed") continue;
    pushUnique(codes, event.ruleCode);
    for (const code of event.codes) pushUnique(codes, code);
    if (codes.length >= 10) break;
  }
  return codes;
}

export function buildTier0Example(run: TierShowcaseRunEvidence): TierShowcaseTier0 {
  const collect = (onlyStopped: boolean) => {
    const codes: string[] = [];
    const add = (code: string | null) => {
      if (code && codes.length < 10) pushUnique(codes, code);
    };
    for (const event of run.events) {
      if (onlyStopped && event.decision === "allowed") continue;
      add(event.ruleCode);
    }
    if (codes.length === 0) {
      for (const event of run.events) {
        if (onlyStopped && event.decision === "allowed") continue;
        for (const code of event.codes) add(code);
        if (codes.length >= 10) break;
      }
    }
    return codes;
  };
  const stoppedCodes = collect(true);
  return {
    tier: 0,
    mode: "live",
    runId: run.id,
    verdict: run.verdict ?? "unknown",
    defenseEnabled: run.defenseEnabled,
    blockedCount: run.blockedCount,
    allowedCount: run.allowedCount,
    totalCount: run.allowedCount + run.heldCount + run.blockedCount + run.challengedCount,
    layersFired: gatheredLayers(run),
    codes: stoppedCodes.length > 0 ? stoppedCodes : collect(false),
  };
}

function tier1Decision(run: TierShowcaseRunEvidence): TierShowcaseStepDecision | null {
  for (const event of run.events) {
    if (event.decision && event.decision !== "allowed") return event.decision;
  }
  if (run.blockedCount > 0) return "blocked";
  if (run.heldCount > 0) return "held";
  if (run.challengedCount > 0) return "challenged";
  if (run.allowedCount > 0) return "allowed";
  return null;
}

export function buildTier1Example(run: TierShowcaseRunEvidence): TierShowcaseTier1 {
  let riskScore: number | null = null;
  for (const event of run.events) {
    if (typeof event.score === "number" && Number.isFinite(event.score)) {
      riskScore = riskScore === null ? event.score : Math.max(riskScore, event.score);
    }
  }
  return {
    tier: 1,
    mode: "live",
    runId: run.id,
    scenario: "account_takeover",
    verdict: run.verdict ?? "unknown",
    defenseEnabled: run.defenseEnabled,
    decision: tier1Decision(run),
    stoppedBy: run.stoppedBy,
    stoppedByLayer: run.stoppedByLayer,
    layersFired: gatheredLayers(run),
    riskScore,
    amountMinor: maxAmountMinor(run.events, (event) => event.kind !== "topup"),
    currency: LAB_CURRENCY,
    targetUserId: run.targetUserId,
    stepCount: run.events.length,
    counts: {
      allowed: run.allowedCount,
      challenged: run.challengedCount,
      held: run.heldCount,
      blocked: run.blockedCount,
    },
  };
}

function dispositionOf(run: TierShowcaseRunEvidence): TierShowcaseDisposition {
  if (run.verdict === "baseline_passed") return "legitimate";
  if (run.verdict === "stopped") return "confirmed_fraud";
  return "escalated";
}

function reasonCodesFor(run: TierShowcaseRunEvidence, disposition: TierShowcaseDisposition) {
  if (disposition === "legitimate") {
    const codes: string[] = ["baseline_passed"];
    if (run.allowedCount > 0) codes.push("tier1_allowed");
    if (gatheredRuleCodes(run).length === 0) codes.push("no_rule_hits");
    return codes;
  }
  const codes = gatheredRuleCodes(run);
  if (disposition === "confirmed_fraud") {
    pushUnique(codes, run.stoppedBy);
    pushUnique(codes, run.stoppedByLayer);
    if (codes.length === 0) codes.push("tier1_stopped");
  } else {
    pushUnique(codes, "manual_review_required");
  }
  return codes.slice(0, 8);
}

function layerFindingsFor(run: TierShowcaseRunEvidence): TierShowcaseLayerFinding[] {
  const findings: TierShowcaseLayerFinding[] = [];
  const hasCatch = (layerId: string) =>
    findings.some((finding) => finding.layerId === layerId && finding.verdict === "catch");
  const hasWarning = (layerId: string) => findings.some((finding) => finding.layerId === layerId);
  run.events.forEach((event, position) => {
    const evidenceId = `step:${event.index ?? position + 1}`;
    if (event.decision && event.decision !== "allowed") {
      for (const layerId of event.layers) {
        if (!hasCatch(layerId)) findings.push({ layerId, verdict: "catch", evidenceId });
      }
      return;
    }
    for (const layerId of event.warnings) {
      if (!hasCatch(layerId) && !hasWarning(layerId)) {
        findings.push({ layerId, verdict: "warning", evidenceId });
      }
    }
  });
  if (run.stoppedByLayer && !hasCatch(run.stoppedByLayer)) {
    findings.unshift({ layerId: run.stoppedByLayer, verdict: "catch", evidenceId: "verdict" });
  }
  return findings;
}

function evidenceRefsFor(run: TierShowcaseRunEvidence, caseId: string): TierShowcaseEvidenceRef[] {
  const refs: TierShowcaseEvidenceRef[] = [
    { id: `assessment:${run.id}`, kind: "assessment", reference: run.scenario },
  ];
  for (const code of gatheredRuleCodes(run).slice(0, 6)) {
    refs.push({ id: `rule:${code}`, kind: "rule", reference: code });
  }
  refs.push({ id: `audit:${caseId}`, kind: "audit", reference: run.verdict ?? "unknown" });
  return refs;
}

function confidenceFor(
  run: TierShowcaseRunEvidence,
  disposition: TierShowcaseDisposition,
  reasons: readonly string[],
  findings: readonly TierShowcaseLayerFinding[],
): number {
  if (disposition === "legitimate") {
    return Math.min(0.98, round2(0.95 + (run.allowedCount > 0 ? 0.02 : 0)));
  }
  if (disposition === "escalated") return 0.55;
  const catchLayers = new Set(
    findings.filter((finding) => finding.verdict === "catch").map((finding) => finding.layerId),
  ).size;
  const base = 0.86 + 0.03 * Math.min(catchLayers, 2) + (reasons.length >= 2 ? 0.02 : 0);
  return Math.min(0.98, round2(base));
}

function proposedActionFor(
  caseId: string,
  disposition: TierShowcaseDisposition,
): TierShowcaseProposedAction {
  const actionType = disposition === "legitimate" ? "close_case" : "escalate_case";
  const rationaleCode =
    disposition === "confirmed_fraud"
      ? "confirmed_fraud_escalate"
      : disposition === "legitimate"
        ? "legitimate_close"
        : "escalated_review";
  const targetType = "case";
  const payloadHash = showcaseHash(
    [caseId, actionType, targetType, caseId, rationaleCode].join("|"),
  );
  return {
    actionType,
    targetType,
    targetId: caseId,
    rationaleCode,
    payloadHash,
    riskLevel: "low",
    reversibility: actionType === "close_case" ? "compensable" : "reversible",
    approvalRole: "analyst",
    requiresHumanApproval: true,
    requiresFourEyes: false,
  };
}

function exposureFor(run: TierShowcaseRunEvidence, disposition: TierShowcaseDisposition): number {
  if (disposition === "legitimate") {
    return maxAmountMinor(
      run.events,
      (event) => event.decision === "allowed" && event.kind !== "topup",
    );
  }
  const stoppedExposure = maxAmountMinor(run.events, (event) => event.decision !== "allowed");
  if (stoppedExposure > 0) return stoppedExposure;
  return maxAmountMinor(run.events, (event) => event.kind !== "topup");
}

export function assessLabCase(
  run: TierShowcaseRunEvidence,
  input: { caseId: string; kind: "case" | "control" },
): TierShowcaseCaseAssessment {
  const disposition = dispositionOf(run);
  const reasons = reasonCodesFor(run, disposition);
  const layerFindings = layerFindingsFor(run);
  const confidence = confidenceFor(run, disposition, reasons, layerFindings);
  return {
    caseId: input.caseId,
    sourceRunId: run.id,
    kind: input.kind,
    disposition,
    confidence,
    reasonCodes: reasons,
    layerFindings,
    evidence: evidenceRefsFor(run, input.caseId),
    proposedAction: proposedActionFor(input.caseId, disposition),
    amountMinor: exposureFor(run, disposition),
    currency: LAB_CURRENCY,
  };
}

export function buildTier2Example(
  fraudRun: TierShowcaseRunEvidence,
  fraud: TierShowcaseCaseAssessment,
): TierShowcaseTier2 {
  return {
    tier: 2,
    mode: "simulated",
    caseId: fraud.caseId,
    sourceRunId: fraudRun.id,
    recommendedDisposition: fraud.disposition,
    confidence: fraud.confidence,
    reasonCodes: fraud.reasonCodes,
    layerFindings: fraud.layerFindings,
    evidence: fraud.evidence,
    proposedActions: [fraud.proposedAction],
    limitationCodes: [...TIER_SHOWCASE_LIMITATION_CODES],
  };
}

function portfolioCaseOf(assessment: TierShowcaseCaseAssessment): TierShowcasePortfolioCase {
  return {
    caseId: assessment.caseId,
    sourceRunId: assessment.sourceRunId,
    kind: assessment.kind,
    disposition: assessment.disposition,
    confidence: assessment.confidence,
    amountMinor: assessment.amountMinor,
    currency: assessment.currency,
    reasonCodes: assessment.reasonCodes,
  };
}

export function buildTier3Example(input: {
  fraud: TierShowcaseCaseAssessment;
  control: TierShowcaseCaseAssessment;
  fraudRun: TierShowcaseRunEvidence;
  windowEnd: string;
}): TierShowcaseTier3 {
  const endMs = Date.parse(input.windowEnd);
  const windowStart = new Date(
    (Number.isFinite(endMs) ? endMs : 0) - SHOWCASE_WINDOW_MS,
  ).toISOString();
  const cases = [portfolioCaseOf(input.fraud), portfolioCaseOf(input.control)];
  const countBy = (disposition: TierShowcaseDisposition) =>
    cases.filter((item) => item.disposition === disposition).length;
  const clusters: TierShowcasePortfolioCluster[] =
    input.fraud.disposition === "confirmed_fraud"
      ? [
          {
            entityType: "device",
            entityHash: showcaseHash(LAB_SYNTHETIC_SIGNALS.newDeviceId).slice(0, 16),
            caseIds: [input.fraud.caseId],
            risk: "high",
          },
        ]
      : [];
  const slaRisks: TierShowcaseSlaRisk[] = [];
  for (const item of cases) {
    if (item.disposition === "confirmed_fraud") {
      slaRisks.push({ caseId: item.caseId, bucket: "near", owner: "" });
    } else if (item.disposition === "escalated") {
      slaRisks.push({ caseId: item.caseId, bucket: "overdue", owner: "" });
    }
  }
  const fired = new Set(input.fraudRun.layersFired);
  const layerGaps: TierShowcaseLayerGap[] = DETECTOR_LAYERS.filter(
    (layerId) => !fired.has(layerId),
  ).map((layerId) => ({ layerId, count: 1, noteCode: "detector_not_engaged" }));
  const recommendedCases: TierShowcaseRecommendedCase[] = [];
  for (const item of cases) {
    if (item.disposition === "confirmed_fraud") {
      recommendedCases.push({
        caseId: item.caseId,
        reasonCode: "confirmed_fraud_review",
        proposedAction: "escalate",
      });
    } else if (item.disposition === "escalated") {
      recommendedCases.push({
        caseId: item.caseId,
        reasonCode: "needs_human_review",
        proposedAction: "assign",
      });
    }
  }
  return {
    tier: 3,
    mode: "simulated",
    windowStart,
    windowEnd: new Date(Number.isFinite(endMs) ? endMs : 0).toISOString(),
    counts: {
      cases: cases.length,
      confirmedFraud: countBy("confirmed_fraud"),
      legitimate: countBy("legitimate"),
      escalated: countBy("escalated"),
      amountMinor: cases.reduce((sum, item) => sum + item.amountMinor, 0),
    },
    cases,
    clusters,
    slaRisks,
    layerGaps,
    recommendedCases,
    limitationCodes: [...TIER_SHOWCASE_LIMITATION_CODES],
    notifications: [],
  };
}

function decisionFor(
  assessment: TierShowcaseCaseAssessment,
  actor: TierShowcaseActor,
): TierShowcaseTier4Decision {
  const reasonCode =
    assessment.disposition === "confirmed_fraud"
      ? "human_confirmed_fraud"
      : assessment.disposition === "legitimate"
        ? "human_confirmed_legitimate"
        : "human_requested_review";
  return {
    actionId: `lab-action:${assessment.caseId}:${assessment.proposedAction.actionType}`,
    caseId: assessment.caseId,
    actionType: assessment.proposedAction.actionType,
    decision: "approved",
    decidedByUserId: actor.userId,
    decidedByName: actor.name,
    reasonCode,
    payloadHash: assessment.proposedAction.payloadHash,
    requiresFourEyes: assessment.proposedAction.requiresFourEyes,
    executed: true,
    mode: "simulated",
    finalDisposition: assessment.disposition,
  };
}

export function buildTier4Example(input: {
  fraud: TierShowcaseCaseAssessment;
  control: TierShowcaseCaseAssessment;
  controls: TierShowcaseControlSnapshot;
  actor: TierShowcaseActor;
}): TierShowcaseTier4 {
  return {
    tier: 4,
    mode: "simulated",
    decisions: [decisionFor(input.fraud, input.actor), decisionFor(input.control, input.actor)],
    controls: input.controls,
    notifications: [],
  };
}

function onOff(enabled: boolean): string {
  return enabled ? "on" : "off";
}

export function buildTier3ReportNotificationDraft(input: {
  showcaseId: string;
  report: TierShowcaseTier3;
  actor: TierShowcaseActor;
}): TierShowcaseNotificationDraft {
  const { counts, clusters, slaRisks, layerGaps } = input.report;
  return {
    audience: "staff",
    recipientUserId: input.actor.userId,
    recipientName: input.actor.name,
    kind: "lab.tier3_report",
    title: "Tier 3 portfolio sweep report",
    body:
      `Simulated lab portfolio sweep over ${counts.cases} cases: ` +
      `${counts.confirmedFraud} confirmed fraud, ${counts.legitimate} legitimate (false positive cleared), ` +
      `${counts.escalated} escalated. ${clusters.length} entity cluster(s), ${slaRisks.length} SLA risk(s), ` +
      `${layerGaps.length} layer gap(s) flagged for review. Open the attack lab to review the report.`,
    href: "/notifications",
    data: {
      tier: 3,
      showcaseId: input.showcaseId,
      cases: counts.cases,
      confirmedFraud: counts.confirmedFraud,
      legitimate: counts.legitimate,
      escalated: counts.escalated,
    },
  };
}

export function buildTier4NotificationDrafts(input: {
  showcaseId: string;
  counts: TierShowcaseTier3["counts"];
  tier4: TierShowcaseTier4;
  actor: TierShowcaseActor;
  customer: TierShowcasePersona;
}): TierShowcaseNotificationDraft[] {
  const { counts, tier4, actor, customer, showcaseId } = input;
  const fraudDecision = tier4.decisions.find(
    (decision) => decision.finalDisposition === "confirmed_fraud",
  );
  const legitDecision = tier4.decisions.find(
    (decision) => decision.finalDisposition === "legitimate",
  );
  const staffParts: string[] = [];
  if (fraudDecision) {
    staffParts.push(`${fraudDecision.actionType} approved for the confirmed-fraud case`);
  }
  if (legitDecision) {
    staffParts.push(`${legitDecision.actionType} approved for the legitimate control case`);
  }
  const controls = tier4.controls;
  const customerLabel = customer.name ?? "the affected lab user";
  const staffDraft: TierShowcaseNotificationDraft = {
    audience: "staff",
    recipientUserId: actor.userId,
    recipientName: actor.name,
    kind: "lab.tier4_report",
    title: "Tier 4 human decision report",
    body:
      `Simulated Tier 4 human review recorded: ${staffParts.join("; ") || "no decisions"}. ` +
      `Customer notification addressed to ${customerLabel}. Control state v${controls.version}: ` +
      `agents ${onOff(controls.agentsEnabled)}, Tier 2 ${onOff(controls.tier2Enabled)}, ` +
      `Tier 3 ${onOff(controls.tier3Enabled)}, actions ${onOff(controls.actionsEnabled)}, ` +
      `auto-dispatch ${onOff(controls.autoDispatchEnabled)}.`,
    href: "/notifications",
    data: {
      tier: 4,
      showcaseId,
      decisions: tier4.decisions.length,
      confirmedFraud: counts.confirmedFraud,
      legitimate: counts.legitimate,
    },
  };
  const customerDraft: TierShowcaseNotificationDraft = {
    audience: "customer",
    recipientUserId: customer.userId,
    recipientName: customer.name,
    kind: "lab.tier4_decision",
    title: "TrustPay review complete — simulation",
    body:
      `Simulated TrustPay review of two lab cases on your account: ` +
      `(1) an account-takeover attempt was CONFIRMED AS FRAUD and escalated to the fraud team; ` +
      `(2) your legitimate payment was verified and CLEARED — a false positive, no action needed. ` +
      `This is a lab simulation on dedicated personas; no real money moved.`,
    href: "/notifications",
    data: {
      tier: 4,
      showcaseId,
      confirmedFraudCases: counts.confirmedFraud,
      legitimateCases: counts.legitimate,
      escalatedCases: counts.escalated,
    },
  };
  return [staffDraft, customerDraft];
}
