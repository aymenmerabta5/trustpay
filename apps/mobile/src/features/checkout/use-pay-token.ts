"use client";

import { usePlatformI18n } from "@/lib/i18n";
import { useCheckoutNav } from "./use-checkout-nav";
import { usePayAttempt } from "./use-pay-attempt";
import { usePayQr } from "./use-pay-qr";
import { usePayTokenForm } from "./use-pay-token-form";
import {
  CHECKOUT_ERROR_KEYS,
  machineErrorCode,
  parseAmountToMinor,
  parseCheckoutToken,
} from "./models";
import { useCheckoutT } from "./use-checkout-translations";
import { useInvalidateCheckout, useInvalidatePaymentLink, usePaymentLink } from "./queries";

export function usePayToken(rawToken: string) {
  const t = useCheckoutT();
  const { locale } = usePlatformI18n();
  const nav = useCheckoutNav();
  const token = parseCheckoutToken(rawToken) ?? "";
  const hasToken = token.length > 0;
  const invalidateLink = useInvalidatePaymentLink(token);
  const invalidateCheckout = useInvalidateCheckout();
  const linkQuery = usePaymentLink(token);
  const link = linkQuery.data ?? null;

  const { form, values, emailValid } = usePayTokenForm();
  const qr = usePayQr({ token, amountValue: values.amount, link });
  const attempt = usePayAttempt({
    token,
    link,
    amount: values.amount,
    guestEmail: values.guestEmail,
    qrFields: qr.fields,
    onPaid: async () => {
      await invalidateLink();
      await invalidateCheckout();
    },
  });

  const errorCode = attempt.error ? machineErrorCode(attempt.error) : null;
  const errorKey = errorCode ? CHECKOUT_ERROR_KEYS[errorCode] : undefined;
  const amountMinor = link ? parseAmountToMinor(values.amount, link.currency) : null;
  const needsAmount = link !== null && link.amountMinor === null;
  const pending = attempt.pending;
  const displayedError = attempt.amountInvalid
    ? t("errors.invalidAmount")
    : attempt.challenge.open
      ? null
      : errorKey
        ? t(`errors.${errorKey}`)
        : attempt.error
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
        attempt.amountChanged();
        form.setFieldValue("amount", value);
      },
      minor: amountMinor,
      needsInput: needsAmount,
      error: attempt.amountInvalid ? t("errors.invalidAmount") : null,
    },
    email: {
      value: values.guestEmail,
      set: (value: string) => form.setFieldValue("guestEmail", value),
      error: emailValid ? null : t("pay.emailInvalid"),
    },
    flow: {
      pending,
      canPay: !pending && emailValid && (!needsAmount || values.amount.trim().length > 0),
      challengeOpen: attempt.challenge.open,
      result: attempt.result,
      displayedError,
      pay: () => {
        if (emailValid) attempt.pay();
      },
      completeChallenge: attempt.challenge.complete,
      cancelChallenge: attempt.challenge.cancel,
    },
    risk: {
      challengeId: attempt.challenge.challengeId,
      demoCode: attempt.challenge.demoCode,
      challenge: attempt.challenge.challenge,
      pending: attempt.challenge.pending,
      failed: attempt.challenge.failed,
      retry: attempt.challenge.retry,
    },
    qr: qr.view,
    nav,
  };
}

export type PayTokenWorkspace = ReturnType<typeof usePayToken>;
