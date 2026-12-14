"use client";

import { useRef, useState } from "react";
import { useAppForm, useStore } from "@/components/ui/form";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { createCheckoutSession, payCheckoutSession } from "./mutations";
import {
  machineErrorCode,
  newIdempotencyKey,
  parseAmountToMinor,
  parseCheckoutToken,
  type CheckoutSessionItem,
} from "./models";
import { useInvalidateCheckout, useInvalidatePaymentLink, usePaymentLink } from "./queries";

const ERROR_KEYS: Record<string, string> = {
  CHECKOUT_INSUFFICIENT_FUNDS: "insufficientFunds",
  CHECKOUT_RISK_BLOCKED: "riskBlocked",
  CHECKOUT_PAYMENT_HELD: "paymentHeld",
  CHECKOUT_ALREADY_PAID: "alreadyPaid",
  CHECKOUT_SESSION_EXPIRED: "sessionExpired",
  CHECKOUT_LINK_EXPIRED: "sessionExpired",
  CHECKOUT_LINK_INACTIVE: "linkClosed",
  CHECKOUT_LINK_CONSUMED: "linkClosed",
  CHECKOUT_SELF_PAYMENT: "selfPayment",
  CHECKOUT_INVALID_AMOUNT: "invalidAmount",
  UNAUTHORIZED: "accountRequired",
};

type PayAction = { kind: "pay"; stepUpCompleted?: boolean };

export function usePayToken(rawToken: string) {
  const t = useTranslations("checkout");
  const token = parseCheckoutToken(rawToken) ?? "";
  const invalidateCheckout = useInvalidateCheckout();
  const invalidateLink = useInvalidatePaymentLink(token);
  const linkQuery = usePaymentLink(token);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [result, setResult] = useState<CheckoutSessionItem | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const createKeyRef = useRef(newIdempotencyKey("web-checkout-create"));
  const payKeyRef = useRef(newIdempotencyKey("web-checkout-pay"));

  const form = useAppForm({
    defaultValues: { amount: "", guestEmail: "" },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (action: PayAction) => {
      const link = linkQuery.data;
      if (!link) return { kind: "no-link" as const };
      const guestEmail = values.guestEmail.trim() ? values.guestEmail.trim() : undefined;
      if (!sessionIdRef.current) {
        const amountMinor = link.amountMinor ?? parseAmountToMinor(values.amount, link.currency);
        if (amountMinor === null) return { kind: "invalid-amount" as const };
        const session = await createCheckoutSession({
          paymentLinkId: token,
          amountMinor,
          currency: link.currency,
          idempotencyKey: createKeyRef.current,
          ...(guestEmail ? { guestEmail } : {}),
        });
        sessionIdRef.current = session.id;
      }
      const paid = await payCheckoutSession({
        sessionId: sessionIdRef.current,
        idempotencyKey: payKeyRef.current,
        ...(action.stepUpCompleted ? { stepUpCompleted: true } : {}),
        ...(guestEmail ? { guestEmail } : {}),
      });
      return { kind: "paid" as const, session: paid.session, invoiceId: paid.invoiceId ?? null };
    },
    {
      onSuccess: async (outcome, _action, isCurrent) => {
        if (!isCurrent()) return;
        if (outcome.kind === "invalid-amount") {
          setAmountInvalid(true);
          return;
        }
        if (outcome.kind === "paid") {
          setAmountInvalid(false);
          setChallengeOpen(false);
          setResult(outcome.session);
          await invalidateLink();
          await invalidateCheckout();
        }
      },
      onError: (error, _action, isCurrent) => {
        if (isCurrent() && machineErrorCode(error) === "CHECKOUT_CHALLENGE_REQUIRED") {
          setChallengeOpen(true);
        }
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? ERROR_KEYS[errorCode] : undefined;
  const link = linkQuery.data ?? null;
  const needsAmount = link !== null && link.amountMinor === null;
  const amountMinor = link ? parseAmountToMinor(values.amount, link.currency) : null;

  return {
    token,
    link,
    loading: linkQuery.isPending,
    loadError: linkQuery.error
      ? machineErrorCode(linkQuery.error) === "CHECKOUT_LINK_NOT_FOUND"
        ? t("pay.notFound")
        : t("pay.unavailable")
      : null,
    needsAmount,
    amount: values.amount,
    setAmount: (value: string) => {
      setAmountInvalid(false);
      form.setFieldValue("amount", value);
    },
    amountMinor,
    guestEmail: values.guestEmail,
    setGuestEmail: (value: string) => form.setFieldValue("guestEmail", value),
    pending: mutation.isPending,
    challengeOpen,
    result,
    displayedError: amountInvalid
      ? t("errors.invalidAmount")
      : challengeOpen
        ? null
        : errorKey
          ? t(`errors.${errorKey}`)
          : mutation.error
            ? t("errors.generic")
            : null,
    pay: () => {
      void mutation.run({ kind: "pay" });
    },
    completeChallenge: () => {
      void mutation.run({ kind: "pay", stepUpCompleted: true });
    },
    cancelChallenge: () => {
      setChallengeOpen(false);
      mutation.reset();
    },
  };
}

export type PayTokenWorkspace = ReturnType<typeof usePayToken>;
