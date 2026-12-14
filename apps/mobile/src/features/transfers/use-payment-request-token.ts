"use client";

import { useRef, useState } from "react";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { declinePaymentRequest, payPaymentRequest } from "./mutations";
import { machineErrorCode, newIdempotencyKey } from "./models";
import { useInvalidatePaymentRequest, usePaymentRequest } from "./queries";
import { useTransfersT } from "./use-transfers-translations";

const ERROR_KEYS: Record<string, string> = {
  TRANSFER_INSUFFICIENT_FUNDS: "insufficientFunds",
  TRANSFER_RISK_BLOCKED: "riskBlocked",
  TRANSFER_CHALLENGE_REQUIRED: "challengeRequired",
  TRANSFER_PAYMENT_HELD: "paymentHeld",
  TRANSFER_REQUEST_ALREADY_PAID: "alreadyPaid",
  TRANSFER_REQUEST_EXPIRED: "requestExpired",
};

type TokenPayAction = { kind: "pay"; stepUpCompleted?: boolean } | { kind: "decline" };

/**
 * Request-token workflow (`/request/<token>` deep links): owns the request
 * query, pay/decline mutation, step-up challenge and idempotency keys so the
 * screen stays a focused view.
 */
export function usePaymentRequestToken(token: string) {
  const t = useTransfersT();
  const invalidateRequest = useInvalidatePaymentRequest(token);
  const query = usePaymentRequest(token);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const payKeyRef = useRef(newIdempotencyKey("mobile-token-pay"));

  const mutation = useAuthOwnedMutation(
    async (action: TokenPayAction) => {
      if (action.kind === "pay") {
        const result = await payPaymentRequest({
          requestId: token,
          idempotencyKey: payKeyRef.current,
          ...(action.stepUpCompleted ? { stepUpCompleted: true } : {}),
        });
        return { kind: "paid" as const, request: result.request };
      }
      const request = await declinePaymentRequest({ requestId: token });
      return { kind: "declined" as const, request };
    },
    {
      onSuccess: async (_outcome, _action, isCurrent) => {
        if (!isCurrent()) return;
        setChallengeOpen(false);
        await invalidateRequest();
      },
      onError: (error, _action, isCurrent) => {
        if (!isCurrent()) return;
        // Keep the challenge sheet only for a step-up error; any other failure
        // (funds, expiry, already paid) must surface its mapped message instead.
        setChallengeOpen(machineErrorCode(error) === "TRANSFER_CHALLENGE_REQUIRED");
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? ERROR_KEYS[errorCode] : undefined;
  const hasToken = token.length > 0;

  return {
    request: query.data ?? null,
    loading: hasToken && query.isPending,
    loadError: !hasToken
      ? t("requestPay.notFound")
      : query.error
        ? machineErrorCode(query.error) === "TRANSFER_REQUEST_NOT_FOUND"
          ? t("requestPay.notFound")
          : t("requestPay.unavailable")
        : null,
    canRetry: hasToken,
    pending: mutation.isPending,
    challengeOpen,
    displayedError: challengeOpen
      ? null
      : errorKey
        ? t(`errors.${errorKey}`)
        : mutation.error
          ? t("errors.generic")
          : null,
    pay: () => {
      void mutation.run({ kind: "pay" });
    },
    decline: () => {
      void mutation.run({ kind: "decline" });
    },
    completeChallenge: () => {
      void mutation.run({ kind: "pay", stepUpCompleted: true });
    },
    cancelChallenge: () => {
      setChallengeOpen(false);
      mutation.reset();
    },
    retry: () => {
      void query.refetch();
    },
  };
}

export type PaymentRequestTokenWorkspace = ReturnType<typeof usePaymentRequestToken>;
