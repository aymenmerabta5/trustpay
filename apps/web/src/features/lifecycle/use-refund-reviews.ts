"use client";

import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { approveRefund, rejectRefund } from "./mutations";
import { machineErrorCode } from "./models";
import { useInvalidateLifecycle, useMyRefunds } from "./queries";

const ERROR_KEYS: Record<string, string> = {
  REFUND_EXCEEDS_CAPTURED: "exceedsCaptured",
  REFUND_DISPUTED: "disputed",
  LIFECYCLE_FORBIDDEN: "forbidden",
  REFUND_RISK_BLOCKED: "riskBlocked",
  REFUND_INSUFFICIENT_FUNDS: "insufficientFunds",
  REFUND_NOT_REVIEWABLE: "invalidState",
};

type ReviewAction = { kind: "approve"; refundId: string } | { kind: "reject"; refundId: string };

/** Merchant-side refund review workflow (incoming requests + approve/reject). */
export function useRefundReviews() {
  const t = useTranslations("lifecycle");
  const invalidate = useInvalidateLifecycle();
  const list = useMyRefunds();

  const mutation = useAuthOwnedMutation(
    async (action: ReviewAction) => {
      if (action.kind === "approve") await approveRefund(action.refundId);
      else await rejectRefund(action.refundId);
      return { kind: "done" as const };
    },
    {
      onSuccess: async (_outcome, _action, isCurrent) => {
        if (!isCurrent()) return;
        await invalidate();
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? ERROR_KEYS[errorCode] : undefined;
  const displayedError = errorKey
    ? t(`errors.${errorKey}`)
    : mutation.error
      ? t("errors.generic")
      : null;

  return {
    items: list.data ?? [],
    loading: list.isPending,
    error: list.error ? t("refunds.unavailable") : null,
    displayedError,
    pending: mutation.isPending,
    approve: (refundId: string) => void mutation.run({ kind: "approve", refundId }),
    reject: (refundId: string) => void mutation.run({ kind: "reject", refundId }),
  };
}

export type RefundReviewsModel = ReturnType<typeof useRefundReviews>;
