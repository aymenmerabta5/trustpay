"use client";

import { useRef, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { requestRefund } from "./mutations";
import { useLifecycleT } from "./use-lifecycle-translations";
import {
  machineErrorCode,
  newIdempotencyKey,
  parseAmountToMinor,
  type RefundRequestView,
} from "./models";
import { useInvalidateLifecycle } from "./queries";

const ERROR_KEYS: Record<string, string> = {
  REFUND_EXCEEDS_CAPTURED: "exceedsCaptured",
  REFUND_DISPUTED: "disputed",
  LIFECYCLE_FORBIDDEN: "forbidden",
  REFUND_PAYMENT_NOT_ELIGIBLE: "notEligible",
  REFUND_RISK_BLOCKED: "riskBlocked",
};

export interface RefundTarget {
  transferId?: string;
  checkoutSessionId?: string;
  invoiceId?: string;
  currency: string;
}

/** Buyer-side refund request workflow for the mobile refund action. */
export function useRefundRequest(target: RefundTarget): RefundRequestView {
  const t = useLifecycleT();
  const invalidate = useInvalidateLifecycle();
  const [open, setOpen] = useState(false);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const idempotencyKeyRef = useRef(newIdempotencyKey("mobile-refund"));

  const form = useForm({
    defaultValues: { amount: "", reason: "" },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async () => {
      const amountMinor = parseAmountToMinor(values.amount, target.currency);
      if (amountMinor === null) return { kind: "invalid" as const };
      await requestRefund({
        ...(target.transferId ? { transferId: target.transferId } : {}),
        ...(target.checkoutSessionId ? { checkoutSessionId: target.checkoutSessionId } : {}),
        ...(target.invoiceId ? { invoiceId: target.invoiceId } : {}),
        amountMinor,
        currency: target.currency,
        ...(values.reason.trim() ? { reason: values.reason.trim() } : {}),
        idempotencyKey: idempotencyKeyRef.current,
      });
      return { kind: "done" as const };
    },
    {
      onSuccess: async (outcome, _input, isCurrent) => {
        if (!isCurrent()) return;
        if (outcome.kind === "invalid") {
          setAmountInvalid(true);
          return;
        }
        setAmountInvalid(false);
        setSubmitted(true);
        setOpen(false);
        await invalidate();
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? ERROR_KEYS[errorCode] : undefined;
  const displayedError = amountInvalid
    ? t("errors.invalidAmount")
    : errorKey
      ? t(`errors.${errorKey}`)
      : mutation.error
        ? t("errors.generic")
        : null;

  return {
    open,
    setOpen: (value: boolean) => {
      setOpen(value);
      if (value) setSubmitted(false);
      else idempotencyKeyRef.current = newIdempotencyKey("mobile-refund");
    },
    submitted,
    pending: mutation.isPending,
    displayedError,
    amount: values.amount,
    setAmount: (value: string) => {
      setAmountInvalid(false);
      form.setFieldValue("amount", value);
    },
    reason: values.reason,
    setReason: (value: string) => form.setFieldValue("reason", value),
    submit: () => void mutation.run(undefined),
  };
}

export type RefundRequestModel = ReturnType<typeof useRefundRequest>;
