import { orpcClient } from "@/lib/orpc";
import type { VerifyChallengeResult } from "./types";

/** Verify a step-up code; on success the server consumes + resumes once. */
export function verifyRiskChallenge(input: {
  challengeId: string;
  code: string;
}): Promise<VerifyChallengeResult> {
  return orpcClient.payments.risk.verifyChallenge(input);
}
