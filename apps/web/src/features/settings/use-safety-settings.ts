"use client";

import { useState } from "react";
import {
  useFreezeAccountMutation,
  useReportFraudMutation,
  useSetMerchantTrustedMutation,
  useVerifyReceiptMutation,
} from "./mutations";
import {
  useMyFraudReportsQuery,
  useSafetyOverviewQuery,
  useTrustedMerchantsQuery,
} from "./queries";

export type ReceiptVerificationView = Awaited<
  ReturnType<ReturnType<typeof useVerifyReceiptMutation>["run"]>
>;

/**
 * Workflow owner for the safety card: it sequences the freeze/report/verify
 * actions and keeps their pending, error and success state, while remote data
 * stays in TanStack Query (`queries.ts`) and the view only receives values.
 */
export function useSafetySettings() {
  const overview = useSafetyOverviewQuery();
  const trusted = useTrustedMerchantsQuery();
  const reports = useMyFraudReportsQuery();
  const trustMutation = useSetMerchantTrustedMutation();
  const freezeMutation = useFreezeAccountMutation();
  const reportMutation = useReportFraudMutation();
  const verifyMutation = useVerifyReceiptMutation();

  const [freezeConfirming, setFreezeConfirming] = useState(false);
  const [freezeReason, setFreezeReason] = useState("");
  const [reportDetails, setReportDetails] = useState("");
  const [reportReceipt, setReportReceipt] = useState("");
  const [receiptReference, setReceiptReference] = useState("");
  const [verification, setVerification] = useState<{
    verified: boolean;
    reference: string;
    merchantName?: string;
    amountMinor?: number;
    currency?: string;
    status?: string;
  } | null>(null);

  return {
    overview: {
      data: overview.data ?? null,
      loading: overview.isPending,
      error: overview.error,
    },
    trustedMerchants: {
      items: trusted.data ?? [],
      loading: trusted.isPending,
      pendingMerchantId: trustMutation.isPending
        ? (trustMutation.variables?.merchantId ?? null)
        : null,
      remove: (merchantId: string) => void trustMutation.run({ merchantId, trusted: false }),
    },
    reports: {
      items: reports.data ?? [],
      loading: reports.isPending,
    },
    freeze: {
      confirming: freezeConfirming,
      reason: freezeReason,
      setReason: setFreezeReason,
      start: () => setFreezeConfirming(true),
      cancel: () => {
        setFreezeConfirming(false);
        setFreezeReason("");
      },
      confirm: () => {
        const reason = freezeReason.trim();
        void freezeMutation.run(reason ? { reason } : {});
      },
      pending: freezeMutation.isPending,
      succeeded: freezeMutation.data?.frozen === true,
      error: freezeMutation.error,
    },
    report: {
      details: reportDetails,
      setDetails: setReportDetails,
      receipt: reportReceipt,
      setReceipt: setReportReceipt,
      submit: () =>
        void reportMutation.run({
          ...(reportDetails.trim() ? { details: reportDetails } : {}),
          ...(reportReceipt.trim() ? { receiptReference: reportReceipt } : {}),
        }),
      pending: reportMutation.isPending,
      reference: reportMutation.data?.reference ?? null,
      error: reportMutation.error,
      reset: () => {
        setReportDetails("");
        setReportReceipt("");
        reportMutation.reset();
      },
    },
    receipt: {
      reference: receiptReference,
      setReference: (value: string) => {
        setReceiptReference(value);
        setVerification(null);
      },
      verify: async () => {
        const outcome = await verifyMutation.run({ reference: receiptReference });
        if (outcome.status === "success") setVerification(outcome.data);
      },
      pending: verifyMutation.isPending,
      result: verification,
      error: verifyMutation.error,
    },
  };
}

export type SafetySettings = ReturnType<typeof useSafetySettings>;
