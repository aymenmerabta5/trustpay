import "server-only";

export interface InsightsActor {
  userId: string;
  role?: string | null;
}

export interface AdminMetrics {
  currency: string;
  activeUsers: number;
  walletsCount: number;
  totalVolumeMinor: number;
  feesCollectedMinor: number;
  openDisputes: number;
  heldRiskEvents: number;
}

export interface InsightsDailyPoint {
  /** UTC calendar day, `YYYY-MM-DD`. */
  date: string;
  volumeMinor: number;
  feesMinor: number;
  payments: number;
  fraud: number;
}

export interface InsightsCurrencyBook {
  currency: string;
  volumeMinor: number;
  feesMinor: number;
  walletBalanceMinor: number;
  heldMinor: number;
}

export interface InsightsSystemWallet {
  currency: string;
  systemKind: string;
  balanceMinor: number;
  heldMinor: number;
}

export interface InsightsRiskMix {
  total: number;
  allow: number;
  challenge: number;
  hold: number;
  block: number;
  pendingReview: number;
}

export interface InsightsRiskRule {
  ruleCode: string;
  count: number;
  block: number;
  hold: number;
}

export interface InsightsDisputeMix {
  open: number;
  underReview: number;
  resolved: number;
  withdrawn: number;
  total: number;
}

export interface InsightsRiskEvent {
  id: string;
  decision: string;
  score: number;
  subjectType: string;
  subjectId: string | null;
  reason: string | null;
  userId: string | null;
  userLabel: string | null;
  createdAt: Date;
}

export interface InsightsAuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorUserId: string | null;
  actorLabel: string | null;
  currency: string | null;
  amountMinor: number | null;
  createdAt: Date;
}

export interface AdminOverview {
  days: number;
  currency: string;
  metrics: AdminMetrics;
  series: InsightsDailyPoint[];
  currencies: InsightsCurrencyBook[];
  systemWallets: InsightsSystemWallet[];
  risk: InsightsRiskMix;
  disputes: InsightsDisputeMix;
  topRules: InsightsRiskRule[];
  recentRiskEvents: InsightsRiskEvent[];
  recentAudit: InsightsAuditEntry[];
  generatedAt: Date;
}

export interface AdminMetricsInput {
  currency?: string;
  from?: Date;
  to?: Date;
}

export interface AdminOverviewInput {
  currency?: string;
  days?: number;
}
