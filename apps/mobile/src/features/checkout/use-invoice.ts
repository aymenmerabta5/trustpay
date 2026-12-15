"use client";

import { useState } from "react";
import { useRouter, type Href } from "expo-router";
import { useAuth } from "@/hooks/use-auth";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { usePlatformI18n } from "@/lib/i18n";
import { invoicePdfFileName, shareInvoicePdfFile } from "./invoice-file";
import { machineErrorCode } from "./models";
import { fetchInvoicePdf, useInvoice } from "./queries";
import { useCheckoutT } from "./use-checkout-translations";

const NOT_FOUND_CODES = new Set(["MERCHANT_INVOICE_NOT_FOUND", "MERCHANT_NOT_FOUND", "NOT_FOUND"]);

/**
 * Buyer invoice workspace: reads the invoice through the merchant contract
 * and shares the payment-scoped PDF through the OS share sheet.
 */
export function useInvoiceWorkspace(invoiceId: string) {
  const t = useCheckoutT();
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const auth = useAuth();
  const query = useInvoice(invoiceId);
  const [shared, setShared] = useState(false);
  const signedOut = !auth.isPending && !auth.isAuthenticated;

  const mutation = useAuthOwnedMutation(
    async (_action: { kind: "share" }, isCurrent) => {
      const invoice = query.data;
      if (!invoice) return { kind: "no-invoice" as const };
      const bytes = await fetchInvoicePdf(invoice);
      if (!isCurrent()) return { kind: "stale" as const };
      const outcome = await shareInvoicePdfFile(
        bytes,
        invoicePdfFileName(invoice.number),
        invoice.number,
      );
      if (!isCurrent()) return { kind: "stale" as const };
      return outcome === "shared"
        ? ({ kind: "shared" } as const)
        : ({ kind: "unavailable" } as const);
    },
    {
      onSuccess: (outcome, _action, isCurrent) => {
        if (isCurrent() && outcome.kind === "shared") setShared(true);
      },
    },
  );

  const errorCode = query.error ? machineErrorCode(query.error) : null;
  const hasId = invoiceId.length > 0;
  const canRetry = hasId && !signedOut;

  return {
    t,
    locale,
    invoice: query.data ?? null,
    signedOut,
    loading: hasId && !signedOut && query.isPending,
    refreshing: query.isFetching && !query.isPending,
    canRetry,
    loadError: !hasId
      ? t("invoice.notFound")
      : signedOut
        ? t("invoice.signInRequired")
        : query.error
          ? NOT_FOUND_CODES.has(errorCode ?? "")
            ? t("invoice.notFound")
            : t("invoice.unavailable")
          : null,
    refresh: () => {
      if (canRetry) void query.refetch();
    },
    pending: mutation.isPending,
    shared,
    shareUnavailable: !mutation.isPending && mutation.data?.kind === "unavailable",
    displayedError: mutation.error ? t("invoice.pdfError") : null,
    share: () => {
      void mutation.run({ kind: "share" });
    },
    signIn: () => {
      router.push("/auth/sign-in" as Href);
    },
    goBack: () => {
      if (router.canGoBack()) router.back();
      else router.replace("/pay" as Href);
    },
  };
}

export type InvoiceWorkspace = ReturnType<typeof useInvoiceWorkspace>;
