"use client";

import type * as React from "react";
import { ChallengeView } from "./components/challenge-view";
import { useRiskChallengeScreen } from "./use-risk-challenge";

/**
 * Step-up OTP challenge screen. Consumes a payments.risk challenge intent
 * (getChallenge/verifyChallenge) created by the money-moving slice that
 * required step-up; successful verification resumes that intent once.
 */
export function RiskChallengeScreen({ challengeId }: { challengeId: string }): React.JSX.Element {
  return <ChallengeView {...useRiskChallengeScreen(challengeId)} />;
}
