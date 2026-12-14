"use client";

import { useState } from "react";
import { Share } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useForm, useStore } from "@tanstack/react-form";
import { env } from "@repo/config/expo";
import { useAuth } from "@/hooks/use-auth";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { useCopy } from "@/hooks/use-copy";
import { usePlatformI18n } from "@/lib/i18n";
import { createPaymentLink, deactivatePaymentLink, reactivatePaymentLink } from "./mutations";
import {
  machineErrorCode,
  normalizeApiBaseUrl,
  parseAmountToMinor,
  payUrlForToken,
  SUPPORTED_CURRENCIES,
  type PaymentLinkItem,
} from "./models";
import { useInvalidateCheckout } from "./queries";
import { useCheckoutT } from "./use-checkout-translations";
import { usePaymentLinksWorkspace } from "./use-payment-links";

const ERROR_KEYS: Record<string, string> = {
  CHECKOUT_MERCHANT_NOT_FOUND: "merchantNotFound",
  CHECKOUT_LINK_SLUG_TAKEN: "slugTaken",
  CHECKOUT_INVALID_AMOUNT: "invalidAmount",
  CHECKOUT_FORBIDDEN: "forbidden",
};

type LinksAction =
  | { kind: "create" }
  | { kind: "deactivate"; linkId: string }
  | { kind: "reactivate"; linkId: string };

/**
 * Merchant payment-links workspace (web `/pay` parity): create shareable
 * links, inspect their QR code, toggle their status and review recent
 * checkout sessions.
 */
export function useCheckoutLinks() {
  const t = useCheckoutT();
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const auth = useAuth();
  const invalidateCheckout = useInvalidateCheckout();
  const signedOut = !auth.isPending && !auth.isAuthenticated;
  const paymentLinks = usePaymentLinksWorkspace(signedOut);
  const [created, setCreated] = useState<PaymentLinkItem | null>(null);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const { copy } = useCopy();
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const payOrigin = normalizeApiBaseUrl(env.EXPO_PUBLIC_APP_URL) ?? "";

  const form = useForm({
    defaultValues: {
      title: "",
      description: "",
      amount: "",
      currency: "USD",
      oneTime: false,
      fixedAmount: true,
    },
    onSubmit: async () => undefined,
  });
  const values = useStore(form.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (action: LinksAction) => {
      if (action.kind === "create") {
        const amountMinor = values.fixedAmount
          ? parseAmountToMinor(values.amount, values.currency)
          : null;
        if (values.fixedAmount && amountMinor === null) return { kind: "invalid-amount" as const };
        const link = await createPaymentLink({
          title: values.title.trim(),
          ...(values.description.trim() ? { description: values.description.trim() } : {}),
          ...(amountMinor !== null ? { amountMinor } : {}),
          currency: values.currency,
          oneTime: values.oneTime,
        });
        return { kind: "created" as const, link };
      }
      if (action.kind === "deactivate") {
        await deactivatePaymentLink(action.linkId);
        return { kind: "deactivated" as const };
      }
      await reactivatePaymentLink(action.linkId);
      return { kind: "reactivated" as const };
    },
    {
      onSuccess: async (outcome, _action, isCurrent) => {
        if (!isCurrent()) return;
        if (outcome.kind === "invalid-amount") {
          setAmountInvalid(true);
          return;
        }
        setAmountInvalid(false);
        await invalidateCheckout();
        if (outcome.kind === "created") {
          setCreated(outcome.link);
          paymentLinks.qr.select(outcome.link.token ?? outcome.link.slug);
          form.setFieldValue("title", "");
          form.setFieldValue("description", "");
          form.setFieldValue("amount", "");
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
  const amountMinor = values.fixedAmount
    ? parseAmountToMinor(values.amount, values.currency)
    : null;

  return {
    t,
    locale,
    payOrigin,
    created,
    auth: {
      signedOut,
      signIn: () => router.push("/auth/sign-in" as Href),
    },
    form: {
      title: values.title,
      setTitle: (value: string) => form.setFieldValue("title", value),
      description: values.description,
      setDescription: (value: string) => form.setFieldValue("description", value),
      amount: values.amount,
      setAmount: (value: string) => {
        setAmountInvalid(false);
        form.setFieldValue("amount", value);
      },
      currency: values.currency,
      setCurrency: (value: string) => form.setFieldValue("currency", value),
      currencies: SUPPORTED_CURRENCIES,
      oneTime: values.oneTime,
      setOneTime: (value: boolean) => form.setFieldValue("oneTime", value),
      fixedAmount: values.fixedAmount,
      setFixedAmount: (value: boolean) => form.setFieldValue("fixedAmount", value),
      amountMinor,
      canCreate:
        values.title.trim().length > 0 &&
        (!values.fixedAmount || amountMinor !== null) &&
        !mutation.isPending,
    },
    links: {
      ...paymentLinks.links,
      copiedToken,
      copy: async (link: PaymentLinkItem) => {
        const token = link.token ?? link.slug;
        if (await copy(payUrlForToken(token, payOrigin))) setCopiedToken(token);
      },
    },
    sessions: paymentLinks.sessions,
    qr: paymentLinks.qr,
    refreshing: paymentLinks.refreshing,
    refresh: paymentLinks.refresh,
    flow: {
      pending: mutation.isPending,
      displayedError,
      create: () => {
        if (!values.title.trim()) return;
        void mutation.run({ kind: "create" });
      },
      deactivate: (linkId: string) => {
        void mutation.run({ kind: "deactivate", linkId });
      },
      reactivate: (linkId: string) => {
        void mutation.run({ kind: "reactivate", linkId });
      },
    },
    shareLink: async (link: PaymentLinkItem) => {
      try {
        await Share.share({ message: payUrlForToken(link.token ?? link.slug, payOrigin) });
      } catch {
        // The OS share sheet can be dismissed; nothing to report.
      }
    },
    nav: {
      openPayLink: (link: PaymentLinkItem) => {
        router.push(`/pay/${link.token ?? link.slug}` as Href);
      },
      openInvoice: (invoiceId: string) => {
        router.push(`/invoices/${invoiceId}` as Href);
      },
      openScan: () => {
        router.push("/pay/scan" as Href);
      },
      goBack: () => {
        if (router.canGoBack()) router.back();
        else router.replace("/dashboard" as Href);
      },
    },
  };
}

export type CheckoutLinksWorkspace = ReturnType<typeof useCheckoutLinks>;
