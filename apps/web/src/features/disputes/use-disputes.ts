"use client";

import { useMemo, useRef, useState } from "react";
import { useAppForm, useStore } from "@/components/ui/form";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { openDispute } from "./mutations";
import { DISPUTE_REASON_CODES, formatMinor, machineErrorCode, newIdempotencyKey } from "./models";
import { useCompletedPayments, useDisputes, useInvalidateDisputes } from "./queries";

const ERROR_KEYS: Record<string, string> = {
  DISPUTE_ALREADY_OPEN: "alreadyOpen",
  DISPUTE_PAYMENT_NOT_ELIGIBLE: "notEligible",
  DISPUTE_PAYMENT_NOT_FOUND: "paymentNotFound",
  DISPUTE_FORBIDDEN: "forbidden",
  DISPUTE_INVALID_AMOUNT: "invalidAmount",
  DISPUTE_RISK_BLOCKED: "riskBlocked",
};

export function useDisputesPage() {
  const t = useTranslations("disputes");
  const invalidateDisputes = useInvalidateDisputes();
  const disputes = useDisputes();
  const payments = useCompletedPayments();
  const [createdId, setCreatedId] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(newIdempotencyKey("web-dispute"));

  const form = useAppForm({
    defaultValues: {
      transferId: "",
      reasonCode: "product_not_received" as string,
      details: "",
    },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);

  const completedPayments = useMemo(() => payments.data ?? [], [payments.data]);
  const selectedPayment = useMemo(
    () => completedPayments.find((payment) => payment.id === values.transferId) ?? null,
    [completedPayments, values.transferId],
  );

  const mutation = useAuthOwnedMutation(
    async () => {
      if (!selectedPayment) return { kind: "no-payment" as const };
      const dispute = await openDispute({
        transferId: selectedPayment.id,
        amountMinor: selectedPayment.amountMinor,
        currency: selectedPayment.currency,
        reasonCode: values.reasonCode,
        ...(values.details.trim() ? { details: values.details.trim() } : {}),
        idempotencyKey: idempotencyKeyRef.current,
      });
      return { kind: "opened" as const, dispute };
    },
    {
      onSuccess: async (outcome, _action, isCurrent) => {
        if (!isCurrent()) return;
        if (outcome.kind !== "opened") return;
        setCreatedId(outcome.dispute.id);
        idempotencyKeyRef.current = newIdempotencyKey("web-dispute");
        form.setFieldValue("details", "");
        await invalidateDisputes();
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

  const reasonOptions = DISPUTE_REASON_CODES.map((code) => ({
    value: code,
    label: t(`reasons.${code}`),
  }));

  return {
    form: {
      transferId: values.transferId,
      setTransferId: (value: string) => form.setFieldValue("transferId", value),
      reasonCode: values.reasonCode,
      setReasonCode: (value: string) => form.setFieldValue("reasonCode", value),
      details: values.details,
      setDetails: (value: string) => form.setFieldValue("details", value),
      reasonOptions,
      selectedPayment,
      selectedAmountLabel: selectedPayment
        ? formatMinor(selectedPayment.amountMinor, selectedPayment.currency)
        : null,
    },
    flow: {
      pending: mutation.isPending,
      displayedError,
      createdId,
      submit: () => {
        void mutation.run(undefined);
      },
    },
    list: {
      items: disputes.data ?? [],
      loading: disputes.isPending,
      error: disputes.error ? t("list.unavailable") : null,
      retry: () => {
        void disputes.refetch();
      },
    },
    payments: {
      items: completedPayments,
      loading: payments.isPending,
      error: payments.error ? t("open.paymentsUnavailable") : null,
    },
  };
}

export type DisputesPageWorkspace = ReturnType<typeof useDisputesPage>;
