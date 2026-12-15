// Contracts of the TrustPay safety capability: customer protections
// (daily limit, merchant trust, account freeze, fraud reports, receipts) and
// the privacy-controlled analyst/auditor projections.

export interface SafetyActor {
  userId: string;
  role?: string | null;
}

export interface DailyLimitStatus {
  currency: string;
  /** Policy limit for the local day, in minor units. */
  limitMinor: number;
  /** Completed outgoing payments since the local day started. */
  spentMinor: number;
  /** max(limit - spent, 0), in minor units. */
  remainingMinor: number;
  /** True when the day's spend already reached the limit. */
  exhausted: boolean;
  /** ISO start of the counted window. */
  windowStart: string;
  /** Where the limit came from: KYC tier default or server override. */
  source: "kyc-tier" | "server-override";
}

export interface SafetyOverview {
  frozen: boolean;
  freezeReason: string | null;
  kycLevel: string;
  dailyLimit: DailyLimitStatus;
  trustedMerchantCount: number;
}

export interface TrustedMerchant {
  merchantId: string;
  businessName: string;
  slug: string;
  ownerUserId: string;
  trustedAt: string;
}

export interface FraudReportInput {
  /** Existing payment/transaction reference; generated when omitted. */
  txnId?: string;
  checkoutSessionId?: string;
  merchantId?: string;
  reasonCodes?: string[];
  details?: string;
  receiptReference?: string;
}

export interface FraudReportResult {
  queueId: string;
  /** Customer-facing case reference (the queue's transaction id). */
  reference: string;
  status: string;
}

export interface CustomerFraudReport {
  reference: string;
  status: string;
  disposition: string | null;
  decision: string;
  flaggedAt: string;
}

export interface ReceiptVerification {
  verified: boolean;
  reference: string;
  merchantName?: string;
  amountMinor?: number;
  currency?: string;
  status?: string;
  paidAt?: string | null;
}

export interface AnalystCasePage {
  items: Record<string, unknown>[];
  nextCursor: string | null;
}

export interface LegalHoldInput {
  /** Data-subject user id whose records must be preserved. */
  subjectUserId: string;
  reason: string;
  reference?: string;
  expiresAt?: string;
}

export interface LegalHoldRecord {
  id: string;
  subjectUserId: string;
  reason: string;
  reference: string | null;
  createdAt: string;
  expiresAt: string | null;
  active: boolean;
}

export interface RetentionSweepResult {
  dryRun: boolean;
  scanned: number;
  anonymised: number;
  keptByHold: number;
  keptWithinWindow: number;
  categories: Record<string, { scanned: number; anonymised: number; held: number }>;
}
