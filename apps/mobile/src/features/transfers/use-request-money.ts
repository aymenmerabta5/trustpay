"use client";

import { useRef, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useAuth } from "@/hooks/use-auth";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import {
  cancelPaymentRequest,
  createPaymentRequest,
  declinePaymentRequest,
  payPaymentRequest,
} from "./mutations";
import { useTransfersT } from "./use-transfers-translations";
import {
  machineErrorCode,
  newIdempotencyKey,
  parseAmountToMinor,
  type PaymentRequestItem,
} from "./models";
import { requestShareUrl } from "./links";
import { useInvalidateTransfers, useMoneyRequests } from "./queries";
import { requestErrorKey } from "./request-errors";
import { shouldRotateAttemptKey } from "./idempotency";

type RequestAction =
  | { kind: "create" }
  | { kind: "pay"; requestId: string; stepUpCompleted?: boolean }
  | { kind: "decline"; requestId: string }
  | { kind: "cancel"; requestId: string };

export function useRequestMoney() {
  const t = useTransfersT();
  const auth = useAuth();
  const invalidateTransfers = useInvalidateTransfers();
  const requests = useMoneyRequests();
  const [created, setCreated] = useState<PaymentRequestItem | null>(null);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [challengeRequestId, setChallengeRequestId] = useState<string | null>(null);
  const createKeyRef = useRef(newIdempotencyKey("mobile-request"));
  const payKeyByRequestRef = useRef(new Map<string, string>());

  const form = useForm({
    defaultValues: {
      payerIdentifier: "",
      amount: "",
      currency: "DZD",
      note: "",
      expiryDays: "7",
    },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (action: RequestAction) => {
      if (action.kind === "create") {
        const amountMinor = parseAmountToMinor(values.amount, values.currency);
        if (amountMinor === null) return { kind: "invalid-amount" as const };
        const days = Number.parseInt(values.expiryDays, 10);
        const expiresAt =
          Number.isFinite(days) && days > 0
            ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
            : undefined;
        const request = await createPaymentRequest({
          ...(values.payerIdentifier.trim()
            ? { payerIdentifier: values.payerIdentifier.trim() }
            : {}),
          amountMinor,
          currency: values.currency,
          ...(values.note.trim() ? { note: values.note.trim() } : {}),
          ...(expiresAt ? { expiresAt } : {}),
          idempotencyKey: createKeyRef.current,
        });
        return { kind: "created" as const, request };
      }
      if (action.kind === "pay") {
        let key = payKeyByRequestRef.current.get(action.requestId);
        if (!key) {
          key = newIdempotencyKey("mobile-pay-request");
          payKeyByRequestRef.current.set(action.requestId, key);
        }
        const result = await payPaymentRequest({
          requestId: action.requestId,
          idempotencyKey: key,
          ...(action.stepUpCompleted ? { stepUpCompleted: true } : {}),
        });
        return { kind: "paid" as const, request: result.request };
      }
      if (action.kind === "decline") {
        const request = await declinePaymentRequest({ requestId: action.requestId });
        return { kind: "declined" as const, request };
      }
      const request = await cancelPaymentRequest(action.requestId);
      return { kind: "cancelled" as const, request };
    },
    {
      onSuccess: async (outcome, action, isCurrent) => {
        if (!isCurrent()) return;
        if (outcome.kind === "invalid-amount") {
          setAmountInvalid(true);
          return;
        }
        setAmountInvalid(false);
        await invalidateTransfers();
        if (outcome.kind === "created") {
          setCreated(outcome.request);
          createKeyRef.current = newIdempotencyKey("mobile-request");
          form.setFieldValue("payerIdentifier", "");
          form.setFieldValue("amount", "");
          form.setFieldValue("note", "");
        }
        if (outcome.kind === "paid" && action.kind === "pay") {
          payKeyByRequestRef.current.delete(action.requestId);
          setChallengeRequestId(null);
        }
      },
      onError: (error, action) => {
        if (action.kind !== "pay") return;
        const code = machineErrorCode(error);
        if (code === "TRANSFER_CHALLENGE_REQUIRED") setChallengeRequestId(action.requestId);
        // A definitive rejection is stored under its idempotency key, so a
        // retry with the same key would replay it; drop it for a fresh attempt.
        if (shouldRotateAttemptKey(code)) payKeyByRequestRef.current.delete(action.requestId);
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = requestErrorKey(errorCode);
  // Paying a request can fail with TRANSFER_CHALLENGE_REQUIRED. The challenge
  // sheet owns that error, so it takes precedence over the mapped message.
  const challengeOpen = challengeRequestId !== null;
  const displayedError = amountInvalid
    ? t("errors.invalidAmount")
    : challengeOpen
      ? null
      : errorKey
        ? t(`errors.${errorKey}`)
        : mutation.error
          ? t("errors.generic")
          : null;

  return {
    form: {
      payerIdentifier: values.payerIdentifier,
      setPayerIdentifier: (value: string) => form.setFieldValue("payerIdentifier", value),
      amount: values.amount,
      setAmount: (value: string) => {
        setAmountInvalid(false);
        form.setFieldValue("amount", value);
      },
      currency: values.currency,
      setCurrency: (value: string) => form.setFieldValue("currency", value),
      note: values.note,
      setNote: (value: string) => form.setFieldValue("note", value),
      expiryDays: values.expiryDays,
      setExpiryDays: (value: string) => form.setFieldValue("expiryDays", value),
    },
    auth: {
      signedOut: !auth.isPending && !auth.isAuthenticated,
    },
    created: {
      request: created,
      shareLink: created ? requestShareUrl(created) : null,
    },
    lists: {
      outgoing: requests.data?.outgoing ?? [],
      incoming: requests.data?.incoming ?? [],
      loading: requests.isPending,
      refreshing: requests.isRefetching,
      error: requests.error ? t("request.unavailable") : null,
      refresh: () => {
        void requests.refetch();
      },
    },
    flow: {
      pending: mutation.isPending,
      displayedError,
      challengeOpen,
    },
    actions: {
      create: () => {
        void mutation.run({ kind: "create" });
      },
      pay: (requestId: string) => {
        void mutation.run({ kind: "pay", requestId });
      },
      decline: (requestId: string) => {
        void mutation.run({ kind: "decline", requestId });
      },
      cancelRequest: (requestId: string) => {
        void mutation.run({ kind: "cancel", requestId });
      },
      completeChallenge: () => {
        if (challengeRequestId) {
          void mutation.run({ kind: "pay", requestId: challengeRequestId, stepUpCompleted: true });
          setChallengeRequestId(null);
        }
      },
      cancelChallenge: () => {
        setChallengeRequestId(null);
        mutation.reset();
      },
    },
  };
}

export type RequestMoneyWorkspace = ReturnType<typeof useRequestMoney>;
