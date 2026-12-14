import type { ApiClient } from "@/lib/orpc";

/** DTOs derived from the frozen payments.risk procedures (type-only). */
export type RiskRule = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["listRules"]>
>["items"][number];
export type RiskEvent = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["listFraudQueue"]>
>["items"][number];
export type BlacklistEntry = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["listBlacklist"]>
>["items"][number];

export type RiskDecision = "allow" | "challenge" | "hold" | "block";
export type ReviewDecision = "allow" | "block" | "dismiss";
export type BlacklistKind = BlacklistEntry["kind"];

// --- C1 QR fraud detection ---

export type AnalystQueueItem = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["listAnalystQueue"]>
>["items"][number];
export type AnalystDecision = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["listAnalystDecisions"]>
>["items"][number];
export type FraudMetrics = Awaited<ReturnType<ApiClient["payments"]["risk"]["getFraudMetrics"]>>;
export type FraudScoreResult = Awaited<ReturnType<ApiClient["payments"]["risk"]["scoreQrPayment"]>>;
export type FraudDecision = FraudScoreResult["decision"];
export type AnalystDisposition = "confirmed_fraud" | "legitimate" | "escalated";
export type FraudReason = FraudScoreResult["reasonCodes"][number];

export interface RiskAmountSnapshot {
  amountMinor: number;
  currency: string;
}
