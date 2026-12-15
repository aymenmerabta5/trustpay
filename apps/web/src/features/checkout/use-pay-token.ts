"use client";

import { useRef, useState } from "react";
import { useAppForm, useStore } from "@/components/ui/form";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import {
  createCheckoutSession,
  checkPaymentAllowed,
  payCheckoutSession,
  useSetMerchantTrustedMutation,
} from "./mutations";
import {
  CHECKOUT_ERROR_KEYS,
  machineErrorCode,
  machineErrorMeta,
  newIdempotencyKey,
  parseAmountToMinor,
  parseCheckoutToken,
  type CheckoutSessionItem,
} from "./models";
import {
  useInvalidateCheckout,
  useInvalidatePaymentLink,
  useMerchantTrust,
  usePaymentLink,
} from "./queries";
import { usePayQr } from "./use-pay-qr";

type PayAction = {
  kind: "pay";
  challenge?: { challengeId: string; otpCode: string };
};

export function usePayToken(rawToken: string) {
  const t = useTranslations("checkout");
  const token = parseCheckoutToken(rawToken) ?? "";
  const invalidateCheckout = useInvalidateCheckout();
  const invalidateLink = useInvalidatePaymentLink(token);
  const linkQuery = usePaymentLink(token);
  const merchantTrust = useMerchantTrust(linkQuery.data?.merchantId);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [devOtpCode, setDevOtpCode] = useState<string | null>(null);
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
  const qr = usePayQr({ token, amountValue: values.amount, link: linkQuery.data ?? null });

  const mutation = useAuthOwnedMutation(
    async (action: PayAction) => {
      const link = linkQuery.data;
      if (!link) return { kind: "no-link" as const };
      const guestEmail = values.guestEmail.trim() ? values.guestEmail.trim() : undefined;
      if (!sessionIdRef.current) {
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
        sessionIdRef.current = session.id;
      }
      const paid = await payCheckoutSession({
        sessionId: sessionIdRef.current,
        idempotencyKey: payKeyRef.current,
        ...(action.challenge
          ? { challengeId: action.challenge.challengeId, otpCode: action.challenge.otpCode }
          : {}),
        ...(guestEmail ? { guestEmail } : {}),
        ...qr.fields(),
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
          const meta = machineErrorMeta(error);
          setChallengeId(typeof meta?.challengeId === "string" ? meta.challengeId : null);
          setDevOtpCode(typeof meta?.otpCode === "string" ? meta.otpCode : null);
          setOtpCode("");
          setChallengeOpen(true);
        }
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? CHECKOUT_ERROR_KEYS[errorCode] : undefined;
  const link = linkQuery.data ?? null;
  const needsAmount = link !== null && link.amountMinor === null;
  const amountMinor = link ? parseAmountToMinor(values.amount, link.currency) : null;
  const trustMutation = useSetMerchantTrustedMutation();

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
    challenge: {
      open: challengeOpen,
      id: challengeId,
      code: otpCode,
      devCode: devOtpCode,
      setCode: setOtpCode,
    },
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
    qr: qr.view,
    merchantTrust: {
      trusted: merchantTrust.trusted,
      pending: trustMutation.isPending,
      toggle: () => {
        if (link) {
          void trustMutation.run({ merchantId: link.merchantId, trusted: !merchantTrust.trusted });
        }
      },
    },
    pay: () => {
      void mutation.run({ kind: "pay" });
    },
    completeChallenge: () => {
      if (!challengeId || !/^\d{6}$/.test(otpCode)) return;
      void mutation.run({ kind: "pay", challenge: { challengeId, otpCode } });
    },
    cancelChallenge: () => {
      setChallengeOpen(false);
      setChallengeId(null);
      setOtpCode("");
      setDevOtpCode(null);
      mutation.reset();
    },
  };
}

export type PayTokenWorkspace = ReturnType<typeof usePayToken>;
