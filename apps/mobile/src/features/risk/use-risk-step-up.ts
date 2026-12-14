"use client";

import { useState } from "react";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { createRiskChallenge, type CreateChallengeInput } from "./mutations";

export interface RiskStepUpIntent {
  challengeId: string;
  /** Simulated delivery: the server returns the code until email delivery is wired. */
  otpCode: string | null;
}

/**
 * Creates a step-up challenge for an action that the server flagged as
 * `challenge` (for example a checkout payment). The owning flow renders the
 * risk challenge card and resumes itself once the code is verified.
 */
export function useRiskStepUp() {
  const [intent, setIntent] = useState<RiskStepUpIntent | null>(null);
  const mutation = useAuthOwnedMutation(
    async (input: CreateChallengeInput) => createRiskChallenge(input),
    {
      onSuccess: (result, _input, isCurrent) => {
        if (!isCurrent()) return;
        setIntent({ challengeId: result.challengeId, otpCode: result.otpCode });
      },
    },
  );

  return {
    intent,
    pending: mutation.isPending,
    failed: mutation.error !== null,
    start: (input: CreateChallengeInput) => {
      if (intent || mutation.isPending) return;
      void mutation.run(input);
    },
    reset: () => {
      setIntent(null);
      mutation.reset();
    },
  };
}

export type RiskStepUpModel = ReturnType<typeof useRiskStepUp>;
