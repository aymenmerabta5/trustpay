import { formatLabMoney, isKnownDefenseLayer, LAB_SCENARIO_CODES } from "./model";

/** Pure view model for the Tier 0 -> Tier 4 showcase. No React or network access. */

export type TierShowcaseDisposition = "confirmed_fraud" | "legitimate" | "escalated";
export type TierShowcaseStepDecision = "allowed" | "challenged" | "held" | "blocked";
export type TierShowcaseLayerVerdict = "catch" | "warning" | "clear";
export type TierShowcaseEvidenceKind = "assessment" | "queue" | "case" | "rule" | "audit";
export type TierShowcaseRiskLevel = "low" | "medium" | "high";
export type TierShowcaseReversibility = "reversible" | "compensable" | "irreversible";
export type TierShowcaseActionDecision = "approved" | "denied" | "revoked";
export type TierShowcaseAudience = "staff" | "customer";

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
  counts: { allowed: number; challenged: number; held: number; blocked: number };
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

export interface TierShowcaseNotification {
  audience: TierShowcaseAudience;
  recipientUserId: string;
  recipientName: string | null;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  data: Record<string, string | number | boolean | null>;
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
  notifications: TierShowcaseNotification[];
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
  controls: {
    agentsEnabled: boolean;
    tier2Enabled: boolean;
    tier3Enabled: boolean;
    actionsEnabled: boolean;
    autoDispatchEnabled: boolean;
    version: number;
    reason: string | null;
    updatedAt: string | null;
  };
  notifications: TierShowcaseNotification[];
}

export interface TierShowcaseReport {
  version: 1;
  mode: "simulated";
  runs: { tier0RunId: string; tier1RunId: string; controlRunId: string };
  tier0: TierShowcaseTier0;
  tier1: TierShowcaseTier1;
  tier2: TierShowcaseTier2;
  tier3: TierShowcaseTier3;
  tier4: TierShowcaseTier4;
}

export interface TierShowcase {
  id: string;
  status: string;
  createdAt: string;
  result: TierShowcaseReport;
}

export type TierShowcaseVerdictKey = "stopped" | "succeeded" | "baseline_passed" | "unknown";

export function verdictKey(verdict: string): TierShowcaseVerdictKey {
  if (verdict === "stopped" || verdict === "succeeded" || verdict === "baseline_passed") {
    return verdict;
  }
  return "unknown";
}

export function shortId(value: string, length = 8): string {
  const trimmed = value.replace(/^case:lab:/, "");
  return trimmed.length > length ? `${trimmed.slice(0, length)}…` : trimmed;
}

export function shortHash(value: string): string {
  return value.length > 12 ? `${value.slice(0, 12)}…` : value;
}

export function formatConfidence(confidence: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(
    confidence,
  );
}

export function formatShowcaseMoney(amountMinor: number, currency: string, locale: string): string {
  return formatLabMoney(amountMinor, currency, locale);
}

export function layerLabelKey(layerId: string): string | null {
  return isKnownDefenseLayer(layerId) ? `layers.${layerId}` : null;
}

export function isKnownScenario(code: string): boolean {
  return code === "qr_adversarial" || (LAB_SCENARIO_CODES as readonly string[]).includes(code);
}
