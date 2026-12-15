"use client";

import { useRef, useState } from "react";
import { useAppForm, useStore } from "@/components/ui/form";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { cancelTransfer, confirmTransfer, sendTransfer } from "./mutations";
import {
  formatMinor,
  machineErrorCode,
  newIdempotencyKey,
  parseAmountToMinor,
  type TransferItem,
} from "./models";
import { useInvalidateTransfers, useTransferHistory } from "./queries";

const ERROR_KEYS: Record<string, string> = {
  TRANSFER_SELF_TRANSFER: "selfTransfer",
  TRANSFER_RECIPIENT_NOT_FOUND: "recipientNotFound",
  TRANSFER_RECIPIENT_BLOCKED: "recipientBlocked",
  TRANSFER_INSUFFICIENT_FUNDS: "insufficientFunds",
  TRANSFER_RISK_BLOCKED: "riskBlocked",
  TRANSFER_CHALLENGE_REQUIRED: "challengeRequired",
  TRANSFER_PAYMENT_HELD: "paymentHeld",
  TRANSFER_INVALID_AMOUNT: "invalidAmount",
};

/**
 * Errors that leave the transfer resumable with the same idempotency key
 * (the row is pending, not failed): a step-up challenge or a risk hold.
 * Every other machine-coded rejection failed the attempt, so the key is
 * rotated to let the user retry after correcting the form. Ambiguous
 * (code-less) failures keep the key so a retry can never double-send.
 */
const RESUMABLE_SEND_ERRORS = new Set(["TRANSFER_CHALLENGE_REQUIRED", "TRANSFER_PAYMENT_HELD"]);

type SendAction =
  | { kind: "send"; stepUpCompleted?: boolean }
  | { kind: "cancel-transfer"; transferId: string }
  | { kind: "confirm-transfer"; transferId: string };

export function useSendTransfer() {
  const t = useTranslations("transfers");
  const invalidateTransfers = useInvalidateTransfers();
  const history = useTransferHistory();
  const [step, setStep] = useState<"details" | "review" | "done">("details");
  const [result, setResult] = useState<TransferItem | null>(null);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const idempotencyKeyRef = useRef(newIdempotencyKey("web-send"));

  const form = useAppForm({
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
          ...(values.escrowHold ? { escrowHold: true } : {}),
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
      onSuccess: async (outcome, action, isCurrent) => {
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
      onError: (error, _action, isCurrent) => {
        if (!isCurrent()) return;
        const code = machineErrorCode(error);
        // A failed attempt keeps its key on the server, so a corrected retry
        // would replay the old error. Rotate only for definitive rejections.
        if (code && !RESUMABLE_SEND_ERRORS.has(code)) {
          idempotencyKeyRef.current = newIdempotencyKey("web-send");
        }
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

  const amountMinor = parseAmountToMinor(values.amount, values.currency);

  return {
    form: {
      recipientIdentifier: values.recipientIdentifier,
      setRecipientIdentifier: (value: string) => form.setFieldValue("recipientIdentifier", value),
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
      escrowHold: values.escrowHold,
      setEscrowHold: (value: boolean) => form.setFieldValue("escrowHold", value),
      amountMinor,
      isCrossCurrency:
        values.recipientCurrency !== "same" && values.recipientCurrency !== values.currency,
      formattedAmount: amountMinor !== null ? formatMinor(amountMinor, values.currency) : null,
    },
    flow: {
      step,
      result,
      challengeOpen,
      pending: mutation.isPending,
      displayedError,
      review: () => {
        if (amountMinor === null || !values.recipientIdentifier.trim()) {
          setAmountInvalid(amountMinor === null);
          return;
        }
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
        idempotencyKeyRef.current = newIdempotencyKey("web-send");
        setStep("details");
      },
      sendAnother: () => {
        setResult(null);
        setStep("details");
        idempotencyKeyRef.current = newIdempotencyKey("web-send");
        form.setFieldValue("recipientIdentifier", "");
        form.setFieldValue("amount", "");
        form.setFieldValue("note", "");
      },
    },
    history: {
      items: history.data ?? [],
      loading: history.isPending,
      error: history.error ? t("history.unavailable") : null,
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
