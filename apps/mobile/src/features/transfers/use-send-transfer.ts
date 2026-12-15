"use client";

import { useRef, useState } from "react";
import { useRouter } from "expo-router";
import { useForm, useStore } from "@tanstack/react-form";
import { useAuth } from "@/hooks/use-auth";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { cancelTransfer, confirmTransfer, sendTransfer } from "./mutations";
import { useTransfersT } from "./use-transfers-translations";
import {
  escrowAllowed,
  formatMinor,
  machineErrorCode,
  newIdempotencyKey,
  parseAmountToMinor,
  sendErrorKey,
  transferErrorKey,
  type TransferItem,
} from "./models";
import { useInvalidateTransfers, useTransferHistory } from "./queries";
import { shouldRotateAttemptKey } from "./idempotency";

type SendAction =
  | { kind: "send"; stepUpCompleted?: boolean }
  | { kind: "cancel-transfer"; transferId: string }
  | { kind: "confirm-transfer"; transferId: string };

export function useSendTransfer() {
  const t = useTransfersT();
  const router = useRouter();
  const auth = useAuth();
  const invalidateTransfers = useInvalidateTransfers();
  const history = useTransferHistory();
  const [step, setStep] = useState<"details" | "review" | "done">("details");
  const [result, setResult] = useState<TransferItem | null>(null);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [recipientInvalid, setRecipientInvalid] = useState(false);
  const idempotencyKeyRef = useRef(newIdempotencyKey("mobile-send"));

  const form = useForm({
    defaultValues: {
      recipientIdentifier: "",
      amount: "",
      currency: "DZD",
      recipientCurrency: "same",
      note: "",
      escrowHold: false,
    },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);
  const isCrossCurrency = !escrowAllowed(values.currency, values.recipientCurrency);

  const mutation = useAuthOwnedMutation(
    async (action: SendAction) => {
      if (action.kind === "send") {
        const amountMinor = parseAmountToMinor(values.amount, values.currency);
        if (amountMinor === null) return { kind: "invalid-amount" as const };
        const transfer = await sendTransfer({
          recipientIdentifier: values.recipientIdentifier.trim(),
          amountMinor,
          currency: values.currency,
          ...(values.recipientCurrency !== "same"
            ? { recipientCurrency: values.recipientCurrency }
            : {}),
          ...(values.note.trim() ? { note: values.note.trim() } : {}),
          idempotencyKey: idempotencyKeyRef.current,
          ...(values.escrowHold && !isCrossCurrency ? { escrowHold: true } : {}),
          ...(action.stepUpCompleted ? { stepUpCompleted: true } : {}),
        });
        return { kind: "sent" as const, transfer };
      }
      if (action.kind === "cancel-transfer") {
        await cancelTransfer(action.transferId);
        return { kind: "cancelled" as const };
      }
      await confirmTransfer(action.transferId);
      return { kind: "confirmed" as const };
    },
    {
      onSuccess: async (outcome, _action, isCurrent) => {
        if (!isCurrent()) return;
        if (outcome.kind === "invalid-amount") {
          setAmountInvalid(true);
          return;
        }
        setAmountInvalid(false);
        await invalidateTransfers();
        if (outcome.kind === "sent") {
          if (outcome.transfer.challengeRequired) {
            setChallengeOpen(true);
            return;
          }
          setChallengeOpen(false);
          setResult(outcome.transfer);
          setStep("done");
        }
      },
      onError: (error, action, isCurrent) => {
        if (!isCurrent() || action.kind !== "send") return;
        const code = machineErrorCode(error);
        // A challenge rejection leaves the transfer pending under the same
        // idempotency key, so reopen the step-up dialog instead of dead-ending.
        setChallengeOpen(code === "TRANSFER_CHALLENGE_REQUIRED");
        if (shouldRotateAttemptKey(code)) {
          idempotencyKeyRef.current = newIdempotencyKey("mobile-send");
        }
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = transferErrorKey(errorCode);
  const displayedErrorKey = sendErrorKey({
    amountInvalid,
    recipientInvalid,
    errorKey,
    hasError: mutation.error !== null,
  });
  const displayedError = !challengeOpen && displayedErrorKey ? t(displayedErrorKey) : null;

  const amountMinor = parseAmountToMinor(values.amount, values.currency);

  return {
    form: {
      recipientIdentifier: values.recipientIdentifier,
      setRecipientIdentifier: (value: string) => {
        setRecipientInvalid(false);
        form.setFieldValue("recipientIdentifier", value);
      },
      amount: values.amount,
      setAmount: (value: string) => {
        setAmountInvalid(false);
        form.setFieldValue("amount", value);
      },
      currency: values.currency,
      setCurrency: (value: string) => form.setFieldValue("currency", value),
      recipientCurrency: values.recipientCurrency,
      setRecipientCurrency: (value: string) => form.setFieldValue("recipientCurrency", value),
      note: values.note,
      setNote: (value: string) => form.setFieldValue("note", value),
      escrowHold: values.escrowHold && !isCrossCurrency,
      setEscrowHold: (value: boolean) => form.setFieldValue("escrowHold", value),
      amountMinor,
      isCrossCurrency,
      formattedAmount: amountMinor !== null ? formatMinor(amountMinor, values.currency) : null,
    },
    auth: {
      signedOut: !auth.isPending && !auth.isAuthenticated,
    },
    flow: {
      step,
      result,
      challengeOpen,
      pending: mutation.isPending,
      displayedError,
      review: () => {
        const recipientMissing = !values.recipientIdentifier.trim();
        setAmountInvalid(amountMinor === null);
        setRecipientInvalid(recipientMissing);
        if (amountMinor === null || recipientMissing) return;
        setStep("review");
      },
      back: () => setStep("details"),
      submit: () => {
        void mutation.run({ kind: "send" });
      },
      completeChallenge: () => {
        void mutation.run({ kind: "send", stepUpCompleted: true });
      },
      cancelChallenge: () => {
        setChallengeOpen(false);
        idempotencyKeyRef.current = newIdempotencyKey("mobile-send");
        mutation.reset();
        setStep("details");
      },
      sendAnother: () => {
        setResult(null);
        setStep("details");
        setAmountInvalid(false);
        setRecipientInvalid(false);
        idempotencyKeyRef.current = newIdempotencyKey("mobile-send");
        form.setFieldValue("recipientIdentifier", "");
        form.setFieldValue("amount", "");
        form.setFieldValue("note", "");
      },
      reportProblem: () => {
        router.push("/disputes");
      },
    },
    history: {
      items: history.data ?? [],
      loading: history.isPending,
      refreshing: history.isRefetching,
      error: history.error ? t("history.unavailable") : null,
      refresh: () => {
        void history.refetch();
      },
      cancelTransfer: (transferId: string) => {
        void mutation.run({ kind: "cancel-transfer", transferId });
      },
      confirmTransfer: (transferId: string) => {
        void mutation.run({ kind: "confirm-transfer", transferId });
      },
    },
  };
}

export type SendTransferWorkspace = ReturnType<typeof useSendTransfer>;
