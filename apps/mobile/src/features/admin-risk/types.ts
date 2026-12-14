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
