import "server-only";

import type { FraudDecisionValue, FraudReasonCode } from "./fraud/policy";
import type {
  FraudAction,
  FraudAmountBand,
  FraudChallengeIntent,
  FraudCostDecision,
} from "./fraud/cost-policy";
import type { QrVerificationSummary } from "./qr/qr-pre-scoring";

export type { FraudDecisionValue, FraudReasonCode };

export type FraudEnvironment = "production" | "sandbox" | "benchmark";

export type AnalystQueueStatus = "pending" | "in_review" | "decided" | "escalated" | "expired";

export type AnalystDisposition = "confirmed_fraud" | "legitimate" | "escalated";

export type DispositionSource = "analyst" | "simulated" | "imported_external";

export type AnalystDecisionAction =
  | "claim"
  | "assign"
  | "release"
  | "request_info"
  | "set_disposition"
  | "escalate"
  | "reopen"
  | "override"
  | "expire"
  | "rescore"
  | "import";

export interface FraudVelocitySignals {
  payerTxnCount1h?: number;
  payerAmountSum1h?: number;
  deviceTxnCount1h?: number;
  merchantTxnCount1h?: number;
}

/** Payment fields accepted by the QR fraud detector. */
export interface ScoreQrPaymentInput {
  /** Amount in DZD (major units). Either this or amountMinor is required. */
  amountDzd?: number;
  /** Amount in minor units (centimes), converted to DZD for the model. */
  amountMinor?: number;
  currency?: string;
  channel: string;
  subjectId?: string;
  /** Stable QR code identity. `subjectId` is the payment id and is never used as a QR. */
  qrId?: string;
  environment?: FraudEnvironment;
  merchantId?: string;
  merchantSectorNaa?: string;
  merchantWilaya?: string;
  scfRevenueAccount?: string;
  payerUserId?: string;
  payerHomeWilaya?: string;
  ipWilaya?: string;
  ipAddress?: string;
  /** Request user agent, used for server-observed device integrity hints. */
  userAgent?: string;
  deviceId?: string;
  deviceOs?: string;
  deviceAgeDays?: number;
  failedPins1h?: number;
  /** ISO-8601 payment time; defaults to now. */
  eventTime?: string;
  timezoneOffsetMinutes?: number;
  /** Raw EMVCo merchant-presented QR payload, validated before scoring. */
  qrPayload?: string;
  /** Where the payload came from; gallery/url scans are warned or rejected. */
  qrSource?: "camera" | "gallery" | "url";
  /** Merchant name printed next to the code; a mismatch is a warning. */
  expectedMerchantName?: string;
}

export interface FraudScoreResult {
  assessmentId: string;
  queueId: string | null;
  decision: FraudDecisionValue;
  /** Internal action: approve / review / challenge / hold / block. */
  action: FraudAction;
  modelDecision: FraudDecisionValue;
  ruleDecision: FraudDecisionValue;
  score: number;
  thresholds: { review: number; block: number };
  amountBand: FraudAmountBand | null;
  expectedLoss: FraudCostDecision | null;
  /** Server-owned step-up intent (OTP / settlement hold); null when none. */
  challengeIntent: FraudChallengeIntent | null;
  reasonCodes: FraudReasonCode[];
  explanations: string[];
  modelName: string;
  modelVersion: string;
  /** QR integrity/merchant verification when a payload was supplied. */
  qrVerification: QrVerificationSummary | null;
}

export interface AnalystQueueItem {
  id: string;
  assessmentId: string | null;
  txnId: string;
  environment: string;
  flaggedAt: Date;
  flaggedBy: string;
  modelName: string | null;
  modelVersion: string | null;
  score: number | null;
  decision: string;
  /** Cost-sensitive action (challenge / hold / block / review / approve). */
  recommendedAction: FraudAction | null;
  amountBand: FraudAmountBand | null;
  /** Expected loss of the recommended action, in minor units (DZD). */
  expectedLossMinor: number | null;
  thresholdReview: number | null;
  thresholdBlock: number | null;
  reasonCodes: string[];
  explanations: string[];
  /** Payment evidence joined from `fraud_assessments` (null when missing). */
  amountMinor: number | null;
  currency: string | null;
  payerUserId: string | null;
  merchantId: string | null;
  deviceId: string | null;
  ipAddress: string | null;
  priority: number;
  status: string;
  assignedAnalystId: string | null;
  assignedAt: Date | null;
  slaDueAt: Date | null;
  disposition: string | null;
  dispositionSource: string | null;
  analystId: string | null;
  dispositionReasonCodes: string[] | null;
  decidedAt: Date | null;
  finalLabel: number | null;
  notes: string | null;
  supersededByQueueId: string | null;
  updatedAt: Date;
}

export interface AnalystDecisionRecord {
  id: string;
  queueId: string;
  txnId: string;
  actorType: string;
  actorId: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  dispositionBefore: string | null;
  dispositionAfter: string | null;
  reasonCodes: string[] | null;
  scoreSnapshot: number | null;
  notes: string | null;
  occurredAt: Date;
  requestId: string | null;
  prevHash: string | null;
  entryHash: string | null;
}

export interface FraudMetrics {
  windowDays: number;
  assessments: {
    total: number;
    approve: number;
    review: number;
    block: number;
    approveRate: number | null;
    reviewRate: number | null;
    blockRate: number | null;
    challenge: number;
    hold: number;
    /** (challenge + hold) / total. */
    frictionRate: number | null;
  };
  queue: {
    open: number;
    decided: number;
    escalated: number;
    oldestOpenAgeHours: number | null;
    /** Mean (decidedAt - flaggedAt) in hours over decided rows in the window. */
    avgDecisionHours: number | null;
    /** Same, restricted to human confirmed_fraud dispositions. */
    avgFraudConfirmationHours: number | null;
  };
  /** Human analyst dispositions only. */
  human: {
    confirmedFraud: number;
    legitimate: number;
    escalated: number;
    /** confirmed_fraud / (confirmed_fraud + legitimate). */
    precisionAtReview: number | null;
    /** confirmed_fraud / (confirmed_fraud + legitimate + escalated). */
    confirmationRate: number | null;
    /** legitimate / (confirmed_fraud + legitimate). */
    falsePositiveRate: number | null;
  };
  /** How much of the window's human label set has passed the maturity delay. */
  labelMaturity: {
    maturityDays: number;
    mature: number;
    immature: number;
    maturityRate: number | null;
  };
  /**
   * Money-weighted KPIs per currency, in integer minor units. Currencies are
   * never summed together.
   */
  money: {
    byCurrency: Array<{
      currency: string;
      assessedVolumeMinor: number;
      blockedVolumeMinor: number;
      blockedLegitimateMinor: number;
      confirmedFraudMinor: number;
      expectedLossMinor: number;
    }>;
  };
  /** Clearly-labelled simulated dispositions; never counted as ground truth. */
  simulated: { confirmedFraud: number; legitimate: number; escalated: number };
  /** Legit payments incorrectly flagged, as far as human review has decided. */
  falseAlarms: number;
  /** Review/block flags that are still unconfirmed candidates. */
  pendingReview: number;
  modelBenchmark: {
    modelVersion: string;
    publishedTestPrAuc: number;
    publishedTestAuc: number;
    refitTestPrAuc: number;
    noScenarioTestPrAuc: number;
    caveat: string;
  };
}
