import type { ApiClient } from "@/lib/orpc";

/** Risk-admin DTOs derived from the frozen payments.risk procedures (type-only). */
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

export interface RiskAmountSnapshot {
  amountMinor: number;
  currency: string;
}

// --- QR fraud analyst queue: decision log and metrics ---

export type AnalystQueueItem = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["listAnalystQueue"]>
>["items"][number];
export type AnalystDecisionRecord = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["listAnalystDecisions"]>
>["items"][number];
export type FraudMetrics = Awaited<ReturnType<ApiClient["payments"]["risk"]["getFraudMetrics"]>>;

type AnalystQueueInput = NonNullable<
  Parameters<ApiClient["payments"]["risk"]["listAnalystQueue"]>[0]
>;
export type AnalystQueueStatus = NonNullable<AnalystQueueInput["status"]>;
export type AnalystQueueDecision = NonNullable<AnalystQueueInput["decision"]>;
export type AnalystDisposition = NonNullable<
  Parameters<ApiClient["payments"]["risk"]["setAnalystDisposition"]>[0]
>["disposition"];
