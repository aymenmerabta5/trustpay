import { orpcClient } from "@/lib/orpc";
import type { ApiClient } from "@/lib/orpc";
import type { VerifyChallengeResult } from "./types";

/** Verify a step-up code; on success the server consumes + resumes once. */
export function verifyRiskChallenge(input: {
  challengeId: string;
  code: string;
}): Promise<VerifyChallengeResult> {
  return orpcClient.payments.risk.verifyChallenge(input);
}

export type CreateChallengeInput = Parameters<ApiClient["payments"]["risk"]["createChallenge"]>[0];
export type CreateChallengeResult = Awaited<
  ReturnType<ApiClient["payments"]["risk"]["createChallenge"]>
>;

/** Create a step-up intent for a money-moving action (owner-scoped). */
export function createRiskChallenge(input: CreateChallengeInput): Promise<CreateChallengeResult> {
  return orpcClient.payments.risk.createChallenge(input);
}
