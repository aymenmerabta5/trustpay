"use client";

import { useMemo, useRef, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useRouter } from "expo-router";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { usePlatformI18n } from "@/lib/i18n";
import { openDispute } from "./mutations";
import {
  DISPUTE_REASON_CODES,
  formatMinor,
  machineErrorCode,
  newIdempotencyKey,
  type OpenDisputeFlow,
  type OpenDisputeFormValues,
} from "./models";
import { useCompletedPayments, useDisputes, useInvalidateDisputes } from "./queries";
import { useDisputesT } from "./use-disputes-translations";

const ERROR_KEYS: Record<string, string> = {
  DISPUTE_ALREADY_OPEN: "alreadyOpen",
  DISPUTE_PAYMENT_NOT_ELIGIBLE: "notEligible",
  DISPUTE_PAYMENT_NOT_FOUND: "paymentNotFound",
  DISPUTE_FORBIDDEN: "forbidden",
  DISPUTE_INVALID_AMOUNT: "invalidAmount",
  DISPUTE_RISK_BLOCKED: "riskBlocked",
};

export function useDisputesPage() {
  const t = useDisputesT();
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const invalidateDisputes = useInvalidateDisputes();
  const disputes = useDisputes();
  const payments = useCompletedPayments();
  const [createdId, setCreatedId] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(newIdempotencyKey("mobile-dispute"));

  const form = useForm({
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
        idempotencyKeyRef.current = newIdempotencyKey("mobile-dispute");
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

  const formValues: OpenDisputeFormValues = {
    transferId: values.transferId,
    selectPayment: (transferId: string) => form.setFieldValue("transferId", transferId),
    reasonCode: values.reasonCode,
    setReasonCode: (value: string) => form.setFieldValue("reasonCode", value),
    reasonOptions: DISPUTE_REASON_CODES.map((code) => ({
      value: code,
      label: t(`reasons.${code}`),
    })),
    details: values.details,
    setDetails: (value: string) => form.setFieldValue("details", value),
    selectedAmountLabel: selectedPayment
      ? formatMinor(selectedPayment.amountMinor, selectedPayment.currency, locale)
      : null,
  };

  const flow: OpenDisputeFlow = {
    pending: mutation.isPending,
    displayedError,
    createdId,
    canSubmit: values.transferId.length > 0 && !mutation.isPending,
    submit: () => {
      if (!values.transferId) return;
      void mutation.run(undefined);
    },
    openCreated: () => {
      if (createdId) router.push(`/disputes/${createdId}`);
    },
  };

  return {
    form: formValues,
    flow,
    list: {
      items: disputes.data ?? [],
      loading: disputes.isPending,
      refreshing: disputes.isRefetching,
      error: disputes.error ? t("list.unavailable") : null,
      refresh: () => {
        void disputes.refetch();
      },
      retry: () => {
        void disputes.refetch();
      },
      openDispute: (disputeId: string) => router.push(`/disputes/${disputeId}`),
    },
    payments: {
      items: completedPayments,
      loading: payments.isPending,
      refreshing: payments.isRefetching,
      error: payments.error ? t("open.paymentsUnavailable") : null,
      refresh: () => {
        void payments.refetch();
      },
      retry: () => {
        void payments.refetch();
      },
    },
    t,
  };
}

export type DisputesPageWorkspace = ReturnType<typeof useDisputesPage>;
