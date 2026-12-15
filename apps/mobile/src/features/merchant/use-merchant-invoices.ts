"use client";
import * as React from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { usePlatformI18n } from "@/lib/i18n";
import { createInvoice, issueInvoice, payInvoice, voidInvoice } from "./mutations";
import {
  canPayInvoice as canPay,
  computeFeePreview,
  formatMerchantAmount,
  merchantErrorKey,
  newIdempotencyKey,
  parseMerchantAmountMinor,
} from "./model";
import {
  merchantErrorCode,
  useInvalidateMerchantQueries,
  type Invoice,
  type Merchant,
} from "./queries";
import { useMerchantT } from "./use-merchant-translations";

type InvoiceValues = {
  payerUserId: string;
  payerEmail: string;
  productId: string;
  amount: string;
  currency: string;
};

type InvoiceAction =
  | { kind: "create"; values: InvoiceValues }
  | { kind: "issue"; invoiceId: string }
  | { kind: "void"; invoiceId: string }
  | { kind: "pay"; invoiceId: string };

interface UseMerchantInvoicesInput {
  merchant: Merchant | null;
  currentUserId: string | null;
}

/** Invoice creation (with fee preview), issue/void, and payer payment. */
export function useMerchantInvoices({ merchant, currentUserId }: UseMerchantInvoicesInput) {
  const t = useMerchantT();
  const { locale } = usePlatformI18n();
  const invalidate = useInvalidateMerchantQueries();
  const [invoiceOpen, setInvoiceOpen] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const invoiceKeyRef = React.useRef(newIdempotencyKey());
  const payKeyByInvoiceRef = React.useRef(new Map<string, string>());

  const invoiceForm = useForm({
    defaultValues: {
      payerUserId: "",
      payerEmail: "",
      productId: "",
      amount: "",
      currency: merchant?.currency ?? "USD",
    } satisfies InvoiceValues,
    onSubmit: async ({ value }) => {
      setFormError(null);
      void mutation.run({ kind: "create", values: value });
    },
  });

  const invoiceValues = useStore(invoiceForm.store, (state) => state.values);
  const feePreview = React.useMemo(() => {
    if (!merchant) return null;
    const amountMinor = parseMerchantAmountMinor(invoiceValues.amount, invoiceValues.currency);
    if (amountMinor === null) return null;
    const { feeMinor, netMinor } = computeFeePreview(
      amountMinor,
      merchant.feeBps,
      merchant.feeFixedMinor,
    );
    return t("invoices.feePreview")
      .replace("{fee}", formatMerchantAmount(feeMinor, invoiceValues.currency, locale))
      .replace("{net}", formatMerchantAmount(netMinor, invoiceValues.currency, locale));
  }, [merchant, invoiceValues.amount, invoiceValues.currency, locale, t]);

  const mutation = useAuthOwnedMutation(
    async (action: InvoiceAction) => {
      if (action.kind === "create") {
        const amountMinor = parseMerchantAmountMinor(action.values.amount, action.values.currency);
        if (amountMinor === null) throw new Error("invalid-amount");
        return await createInvoice({
          ...(action.values.payerUserId.trim()
            ? { payerUserId: action.values.payerUserId.trim() }
            : {}),
          ...(action.values.payerEmail.trim()
            ? { payerEmail: action.values.payerEmail.trim() }
            : {}),
          ...(action.values.productId ? { productId: action.values.productId } : {}),
          currency: action.values.currency,
          amountMinor,
          idempotencyKey: invoiceKeyRef.current,
        });
      }
      if (action.kind === "issue") return await issueInvoice(action.invoiceId);
      if (action.kind === "void") return await voidInvoice(action.invoiceId);
      let key = payKeyByInvoiceRef.current.get(action.invoiceId);
      if (!key) {
        key = newIdempotencyKey();
        payKeyByInvoiceRef.current.set(action.invoiceId, key);
      }
      return await payInvoice({ invoiceId: action.invoiceId, idempotencyKey: key });
    },
    {
      onSuccess: async (_result, action, isCurrent) => {
        await invalidate();
        if (!isCurrent()) return;
        setFormError(null);
        if (action.kind === "create") {
          invoiceKeyRef.current = newIdempotencyKey();
          invoiceForm.reset();
          setInvoiceOpen(false);
        } else if (action.kind === "pay") {
          payKeyByInvoiceRef.current.delete(action.invoiceId);
        }
      },
      onError: (error) => {
        if (error.message === "invalid-amount") {
          setFormError(t("errors.invalidAmount"));
          return;
        }
        const key = merchantErrorKey(merchantErrorCode(error));
        setFormError(key ? t(key) : t("errors.generic"));
      },
    },
  );

  function canPayInvoice(invoice: Invoice): boolean {
    return canPay(invoice, merchant, currentUserId);
  }

  function openInvoice(): void {
    setFormError(null);
    setInvoiceOpen(true);
  }

  return {
    invoiceForm,
    invoiceOpen,
    setInvoiceOpen,
    openInvoice,
    formError,
    pending: mutation.isPending,
    feePreview,
    canPayInvoice,
    issueInvoice: (invoiceId: string) => {
      setFormError(null);
      void mutation.run({ kind: "issue", invoiceId });
    },
    voidInvoice: (invoiceId: string) => {
      setFormError(null);
      void mutation.run({ kind: "void", invoiceId });
    },
    payInvoice: (invoiceId: string) => {
      setFormError(null);
      void mutation.run({ kind: "pay", invoiceId });
    },
  };
}

export type MerchantInvoicesModel = ReturnType<typeof useMerchantInvoices>;
