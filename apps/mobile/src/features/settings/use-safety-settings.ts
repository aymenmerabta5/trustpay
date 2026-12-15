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

export interface ReceiptVerificationState {
  verified: boolean;
  reference: string;
  merchantName?: string;
  amountMinor?: number;
  currency?: string;
  status?: string;
}

/**
 * Workflow owner for the mobile safety section: remote reads stay in
 * TanStack Query (`queries.ts`), writes in `mutations.ts`, and this hook keeps
 * the local form/sequence state.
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
  const [receiptReference, setReceiptReference] = useState("");
  const [verification, setVerification] = useState<ReceiptVerificationState | null>(null);
  const [trustMerchantId, setTrustMerchantId] = useState("");

  return {
    overview: overview.data ?? null,
    overviewLoading: overview.isPending,
    trustedMerchants: trusted.data ?? [],
    trust: {
      merchantId: trustMerchantId,
      setMerchantId: setTrustMerchantId,
      add: () => {
        const merchantId = trustMerchantId.trim();
        if (!merchantId) return;
        void trustMutation.run({ merchantId, trusted: true }).then((outcome) => {
          if (outcome.status === "success") setTrustMerchantId("");
        });
      },
      error: trustMutation.error,
    },
    untrust: {
      remove: (merchantId: string) => void trustMutation.run({ merchantId, trusted: false }),
      pendingMerchantId: trustMutation.isPending
        ? (trustMutation.variables?.merchantId ?? null)
        : null,
      error: trustMutation.error,
    },
    reports: reports.data ?? [],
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
      succeeded: freezeMutation.isSuccess,
      error: freezeMutation.error,
    },
    report: {
      details: reportDetails,
      setDetails: setReportDetails,
      submit: () => {
        const details = reportDetails.trim();
        void reportMutation.run(details ? { details } : {});
      },
      pending: reportMutation.isPending,
      reference: reportMutation.data?.reference ?? null,
      error: reportMutation.error,
    },
    receipt: {
      reference: receiptReference,
      setReference: (value: string) => {
        setReceiptReference(value);
        setVerification(null);
      },
      verify: async () => {
        const outcome = await verifyMutation.run({ reference: receiptReference });
        if (outcome.status === "success") {
          setVerification({
            verified: outcome.data.verified,
            reference: outcome.data.reference,
            ...(outcome.data.merchantName !== undefined
              ? { merchantName: outcome.data.merchantName }
              : {}),
            ...(outcome.data.amountMinor !== undefined
              ? { amountMinor: outcome.data.amountMinor }
              : {}),
            ...(outcome.data.currency !== undefined ? { currency: outcome.data.currency } : {}),
            ...(outcome.data.status !== undefined ? { status: outcome.data.status } : {}),
          });
        }
      },
      pending: verifyMutation.isPending,
      result: verification,
      error: verifyMutation.error,
    },
  };
}

export type SafetySettings = ReturnType<typeof useSafetySettings>;
