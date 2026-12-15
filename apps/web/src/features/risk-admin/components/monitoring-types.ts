/** Typed props shared by the monitoring dashboard views. */

export interface MonitoringSnapshot {
  id: string;
  capturedAt: string;
  windowStart: string;
  windowEnd: string;
  windowMinutes: number;
  modelVersion: string | null;
  assessmentCount: number;
  featureReports: {
    feature: string;
    psi: number;
    ks: number;
    status: string;
    expectedCount: number;
    actualCount: number;
  }[];
  scorePsi: number;
  scoreKs: number;
  calibrationEce: number;
  calibrationBrier: number;
  reviewRate: number;
  reviewRateBaseline: number;
  reviewRateDrift: number;
  status: string;
}

export interface MonitoringAlert {
  id: string;
  metric: string;
  level: string;
  message: string;
}

export interface MonitoringModel {
  id: string;
  modelName: string;
  modelVersion: string;
  status: string;
  thresholds: Record<string, number>;
}

export interface MonitoringFailsafeEvent {
  id: string;
  mode: string;
  decision: string;
  action: string;
  amountMinor: number;
  latencyMs: number;
}

export interface MonitoringChainVerification {
  analyst: {
    valid: boolean;
    index: number | null;
    entryId: string | null;
    violation: string | null;
  };
  decisionInputs: {
    valid: boolean;
    index: number | null;
    entryId: string | null;
    violation: string | null;
    checked: number;
  };
  chainLength: { analyst: number; decisionInputs: number };
  truncated: boolean;
}

export interface MonitoringDashboardProps {
  translate: (key: MonitoringMessageKey, values?: Record<string, string | number>) => string;
  snapshot: MonitoringSnapshot | null;
  alerts: readonly MonitoringAlert[];
  models: readonly MonitoringModel[];
  failsafeEvents: readonly MonitoringFailsafeEvent[];
  verification: MonitoringChainVerification | null;
  pending: boolean;
  onRun: () => void;
  onAcknowledge: (alertId: string) => void;
  onActivate: (modelId: string) => void;
  onShadow: (modelId: string) => void;
  onRollback: () => void;
  onVerify: () => void;
}

/** The subset of risk message keys the monitoring views use. */
export type MonitoringMessageKey =
  | "monitoring.title"
  | "monitoring.description"
  | "monitoring.run"
  | "monitoring.running"
  | "monitoring.noSnapshot"
  | "monitoring.status"
  | "monitoring.assessments"
  | "monitoring.scorePsi"
  | "monitoring.scoreKs"
  | "monitoring.calibrationEce"
  | "monitoring.calibrationBrier"
  | "monitoring.reviewRate"
  | "monitoring.alertsTitle"
  | "monitoring.noAlerts"
  | "monitoring.acknowledge"
  | "monitoring.modelsTitle"
  | "monitoring.noModels"
  | "monitoring.champion"
  | "monitoring.challenger"
  | "monitoring.activate"
  | "monitoring.shadow"
  | "monitoring.rollback"
  | "monitoring.chainTitle"
  | "monitoring.chainAnalyst"
  | "monitoring.chainInputs"
  | "monitoring.verify"
  | "monitoring.chainValid"
  | "monitoring.chainInvalid"
  | "monitoring.chainEmpty"
  | "monitoring.failsafeTitle"
  | "monitoring.noFailsafe"
  | "monitoring.actionError";
