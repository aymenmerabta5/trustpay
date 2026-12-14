import type { ApiClient } from "@/lib/orpc";

/** Challenge intent DTOs from the frozen payments.risk procedures (type-only). */
export type RiskChallenge = Awaited<ReturnType<ApiClient["payments"]["risk"]["getChallenge"]>>;
export type VerifyChallengeResult = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["verifyChallenge"]>
>;
export type ChallengeStatus = RiskChallenge["status"];
