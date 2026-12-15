"use client";

import { useRef, useState } from "react";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { useCheckoutRisk } from "./use-checkout-risk";
import {
  checkPaymentAllowed,
  createCheckoutSession,
  payCheckoutSession,
  type CheckoutQrFields,
} from "./mutations";
import {
  machineErrorCode,
  newIdempotencyKey,
  parseAmountToMinor,
  type CheckoutSessionItem,
  type PaymentLinkItem,
} from "./models";

type PayAction = { kind: "pay"; challengeId?: string };

interface CreatedSession {
  id: string;
  amountMinor: number;
  currency: string;
}

/**
 * Owns one checkout payment attempt: the session is created lazily on the
 * first pay, its idempotency keys survive step-up retries, and the inline
 * risk challenge can interrupt, resume, or cancel the payment. The screen
 * workflow supplies the current fields and receives the settled outcome.
 */
export function usePayAttempt(input: {
  token: string;
  link: PaymentLinkItem | null;
  amount: string;
  guestEmail: string;
  qrFields: () => CheckoutQrFields;
  onPaid: () => Promise<void>;
}) {
  const risk = useCheckoutRisk();
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [result, setResult] = useState<CheckoutSessionItem | null>(null);
  const sessionRef = useRef<CreatedSession | null>(null);
  const createKeyRef = useRef(newIdempotencyKey("mobile-checkout-create"));
  const payKeyRef = useRef(newIdempotencyKey("mobile-checkout-pay"));

  function reset(): void {
    sessionRef.current = null;
    createKeyRef.current = newIdempotencyKey("mobile-checkout-create");
    payKeyRef.current = newIdempotencyKey("mobile-checkout-pay");
    risk.reset();
    setChallengeOpen(false);
  }

  const mutation = useAuthOwnedMutation(
    async (action: PayAction) => {
      const link = input.link;
      if (!link) return { kind: "no-link" as const };
      const guestEmail = input.guestEmail.trim() ? input.guestEmail.trim() : undefined;
      if (!sessionRef.current) {
        const amountMinor = link.amountMinor ?? parseAmountToMinor(input.amount, link.currency);
        if (amountMinor === null) return { kind: "invalid-amount" as const };
        // Server-side daily-limit preflight; the safety service is authoritative.
        await checkPaymentAllowed({ amountMinor, currency: link.currency });
        const session = await createCheckoutSession({
          paymentLinkId: input.token,
          amountMinor,
          currency: link.currency,
          idempotencyKey: createKeyRef.current,
          ...(guestEmail ? { guestEmail } : {}),
          ...input.qrFields(),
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
        ...input.qrFields(),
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
          await input.onPaid();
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

  /** Clears amount validation; a new value starts a fresh attempt when idle. */
  function amountChanged(): void {
    setAmountInvalid(false);
    if (!mutation.isPending && !result) reset();
  }

  return {
    pending: mutation.isPending,
    error: mutation.error,
    result,
    amountInvalid,
    challenge: {
      open: challengeOpen,
      challengeId: risk.challengeId,
      demoCode: risk.demoCode,
      challenge: risk.challenge,
      pending: risk.pending,
      failed: risk.failed,
      complete: () => {
        const challengeId = risk.challengeId;
        if (challengeId) void mutation.run({ kind: "pay", challengeId });
      },
      cancel: () => {
        setChallengeOpen(false);
        risk.reset();
        mutation.reset();
      },
      retry: () => {
        const session = sessionRef.current;
        if (session) risk.start(session);
      },
    },
    pay: () => {
      void mutation.run({ kind: "pay" });
    },
    amountChanged,
  };
}

export type PayAttempt = ReturnType<typeof usePayAttempt>;
