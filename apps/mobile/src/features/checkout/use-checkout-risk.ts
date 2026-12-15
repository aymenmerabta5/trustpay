"use client";

import { useRiskChallengeScreen } from "@/features/risk/use-risk-challenge";
import { useRiskStepUp } from "@/features/risk/use-risk-step-up";

export interface CheckoutRiskTarget {
  id: string;
  amountMinor: number;
  currency: string;
}

/**
 * Bridges a challenged checkout payment to the risk slice: creates a step-up
 * intent for the checkout session and exposes the inline OTP challenge the
 * pay screen renders. The payment is resumed by the owning pay flow.
 */
export function useCheckoutRisk() {
  const stepUp = useRiskStepUp();
  const challenge = useRiskChallengeScreen(stepUp.intent?.challengeId ?? "");
  return {
    challengeId: stepUp.intent?.challengeId ?? null,
    demoCode: stepUp.intent?.otpCode ?? null,
    challenge,
    pending: stepUp.pending,
    failed: stepUp.failed,
    start: (target: CheckoutRiskTarget) =>
      stepUp.start({
        action: "checkout",
        amountMinor: target.amountMinor,
        currency: target.currency,
        subjectId: target.id,
        payload: {
          type: "payment",
          subjectType: "checkout_session",
          subjectId: target.id,
        },
      }),
    reset: () => {
      stepUp.reset();
      challenge.reset();
    },
  };
}

export type CheckoutRisk = ReturnType<typeof useCheckoutRisk>;
