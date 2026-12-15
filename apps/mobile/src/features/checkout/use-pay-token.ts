"use client";

import { useRef, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { usePlatformI18n } from "@/lib/i18n";
import { useCheckoutRisk } from "./use-checkout-risk";
import { useCheckoutNav } from "./use-checkout-nav";
import { usePayQr } from "./use-pay-qr";
import { createCheckoutSession, checkPaymentAllowed, payCheckoutSession } from "./mutations";
import {
  CHECKOUT_ERROR_KEYS,
  isValidGuestEmail,
  machineErrorCode,
  newIdempotencyKey,
  parseAmountToMinor,
  parseCheckoutToken,
  type CheckoutSessionItem,
} from "./models";
import { useCheckoutT } from "./use-checkout-translations";
import { useInvalidateCheckout, useInvalidatePaymentLink, usePaymentLink } from "./queries";

type PayAction = { kind: "pay"; challengeId?: string };

interface CreatedSession {
  id: string;
  amountMinor: number;
  currency: string;
}

export function usePayToken(rawToken: string) {
  const t = useCheckoutT();
  const { locale } = usePlatformI18n();
  const nav = useCheckoutNav();
  const token = parseCheckoutToken(rawToken) ?? "";
  const hasToken = token.length > 0;
  const invalidateLink = useInvalidatePaymentLink(token);
  const invalidateCheckout = useInvalidateCheckout();
  const linkQuery = usePaymentLink(token);
  const risk = useCheckoutRisk();
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [result, setResult] = useState<CheckoutSessionItem | null>(null);
  const sessionRef = useRef<CreatedSession | null>(null);
  const createKeyRef = useRef(newIdempotencyKey("mobile-checkout-create"));
  const payKeyRef = useRef(newIdempotencyKey("mobile-checkout-pay"));

  const form = useForm({
    defaultValues: { amount: "", guestEmail: "" },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);
  const emailValid = isValidGuestEmail(values.guestEmail);
  const qr = usePayQr({ token, amountValue: values.amount, link: linkQuery.data ?? null });

  function resetAttempt(): void {
    sessionRef.current = null;
    createKeyRef.current = newIdempotencyKey("mobile-checkout-create");
    payKeyRef.current = newIdempotencyKey("mobile-checkout-pay");
    risk.reset();
    setChallengeOpen(false);
  }

  const mutation = useAuthOwnedMutation(
    async (action: PayAction) => {
      const link = linkQuery.data;
      if (!link) return { kind: "no-link" as const };
      const guestEmail = values.guestEmail.trim() ? values.guestEmail.trim() : undefined;
      if (!sessionRef.current) {
        const amountMinor = link.amountMinor ?? parseAmountToMinor(values.amount, link.currency);
        if (amountMinor === null) return { kind: "invalid-amount" as const };
        // Server-side daily-limit preflight; the safety service is authoritative.
        await checkPaymentAllowed({ amountMinor, currency: link.currency });
        const session = await createCheckoutSession({
          paymentLinkId: token,
          amountMinor,
          currency: link.currency,
          idempotencyKey: createKeyRef.current,
          ...(guestEmail ? { guestEmail } : {}),
          ...qr.fields(),
        });
        sessionRef.current = {
          id: session.id,
          amountMinor: session.amountMinor,
          currency: session.currency,
        };
      }
      const paid = await payCheckoutSession({
        sessionId: sessionRef.current.id,
        idempotencyKey: payKeyRef.current,
        ...(action.challengeId ? { challengeId: action.challengeId } : {}),
        ...(guestEmail ? { guestEmail } : {}),
        ...qr.fields(),
      });
      return {
        kind: "paid" as const,
        session: { ...paid.session, invoiceId: paid.invoiceId ?? paid.session.invoiceId ?? null },
      };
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
          risk.reset();
          setResult(outcome.session);
          await invalidateLink();
          await invalidateCheckout();
        }
      },
      onError: (error, _action, isCurrent) => {
        if (!isCurrent()) return;
        if (machineErrorCode(error) === "CHECKOUT_CHALLENGE_REQUIRED") {
          setChallengeOpen(true);
          const session = sessionRef.current;
          if (session) risk.start(session);
          return;
        }
        // A resumed payment can fail for another reason (funds, expiry…):
        // drop the challenge card so the real error is visible.
        setChallengeOpen(false);
        risk.reset();
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? CHECKOUT_ERROR_KEYS[errorCode] : undefined;
  const link = linkQuery.data ?? null;
  const amountMinor = link ? parseAmountToMinor(values.amount, link.currency) : null;
  const needsAmount = link !== null && link.amountMinor === null;
  const pending = mutation.isPending;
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
    t,
    locale,
    link,
    query: {
      loading: hasToken && linkQuery.isPending,
      refreshing: linkQuery.isFetching && !linkQuery.isPending,
      canRetry: hasToken,
      refresh: () => {
        void linkQuery.refetch();
      },
      loadError: !hasToken
        ? t("pay.invalidLink")
        : linkQuery.error
          ? machineErrorCode(linkQuery.error) === "CHECKOUT_LINK_NOT_FOUND"
            ? t("pay.notFound")
            : t("pay.unavailable")
          : null,
    },
    amount: {
      value: values.amount,
      set: (value: string) => {
        setAmountInvalid(false);
        if (!pending && !result) resetAttempt();
        form.setFieldValue("amount", value);
      },
      minor: amountMinor,
      needsInput: needsAmount,
      error: amountInvalid ? t("errors.invalidAmount") : null,
    },
    email: {
      value: values.guestEmail,
      set: (value: string) => form.setFieldValue("guestEmail", value),
      error: emailValid ? null : t("pay.emailInvalid"),
    },
    flow: {
      pending,
      canPay: !pending && emailValid && (!needsAmount || values.amount.trim().length > 0),
      challengeOpen,
      result,
      displayedError,
      pay: () => {
        if (emailValid) void mutation.run({ kind: "pay" });
      },
      completeChallenge: () => {
        const challengeId = risk.challengeId;
        if (challengeId) void mutation.run({ kind: "pay", challengeId });
      },
      cancelChallenge: () => {
        setChallengeOpen(false);
        risk.reset();
        mutation.reset();
      },
    },
    risk: {
      challengeId: risk.challengeId,
      demoCode: risk.demoCode,
      challenge: risk.challenge,
      pending: risk.pending,
      failed: risk.failed,
      retry: () => {
        const session = sessionRef.current;
        if (session) risk.start(session);
      },
    },
    qr: qr.view,
    nav,
  };
}

export type PayTokenWorkspace = ReturnType<typeof usePayToken>;
