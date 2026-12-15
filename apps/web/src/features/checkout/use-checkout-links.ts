"use client";

import { useState } from "react";
import { useAppForm, useStore } from "@/components/ui/form";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { createPaymentLink, deactivatePaymentLink, reactivatePaymentLink } from "./mutations";
import { machineErrorCode, parseAmountToMinor, type PaymentLinkItem } from "./models";
import { useCheckoutSessions, useInvalidateCheckout, usePaymentLinks, useQrCode } from "./queries";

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

export function useCheckoutLinks() {
  const t = useTranslations("checkout");
  const invalidateCheckout = useInvalidateCheckout();
  const linksQuery = usePaymentLinks();
  const sessionsQuery = useCheckoutSessions();
  const [created, setCreated] = useState<PaymentLinkItem | null>(null);
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [qrToken, setQrToken] = useState<string | null>(null);
  const qrQuery = useQrCode(qrToken);

  const form = useAppForm({
    defaultValues: {
      title: "",
      description: "",
      amount: "",
      currency: "DZD",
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
          setQrToken(outcome.link.token ?? outcome.link.slug);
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
      oneTime: values.oneTime,
      setOneTime: (value: boolean) => form.setFieldValue("oneTime", value),
      fixedAmount: values.fixedAmount,
      setFixedAmount: (value: boolean) => form.setFieldValue("fixedAmount", value),
      amountMinor,
    },
    links: linksQuery.data ?? [],
    linksLoading: linksQuery.isPending,
    linksError: linksQuery.error ? t("links.unavailable") : null,
    sessions: sessionsQuery.data ?? [],
    sessionsLoading: sessionsQuery.isPending,
    created,
    qr: {
      token: qrToken,
      dataUrl: qrQuery.data?.dataUrl ?? null,
      payload: qrQuery.data?.payload ?? null,
      loading: qrQuery.isPending && qrToken !== null,
      toggle: (token: string) => setQrToken((current) => (current === token ? null : token)),
    },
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
  };
}

export type CheckoutLinksWorkspace = ReturnType<typeof useCheckoutLinks>;
