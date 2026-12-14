"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { fetchInvoicePdf } from "./mutations";
import { machineErrorCode } from "./models";
import { useInvoice } from "./queries";

/** Buyer invoice view: reads via the merchant invoice contract and downloads
 *  the payment-scoped invoice PDF. */
export function useInvoiceWorkspace(invoiceId: string) {
  const t = useTranslations("checkout");
  const query = useInvoice(invoiceId);
  const [downloaded, setDownloaded] = useState(false);

  const mutation = useAuthOwnedMutation(
    async (_action: { kind: "download" }, isCurrent) => {
      const invoice = query.data;
      if (!invoice) return { kind: "no-invoice" as const };

      const blob = await fetchInvoicePdf(invoice.id);
      if (!isCurrent()) return { kind: "stale" as const };

      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `trustpay-invoice-${invoice.number.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        URL.revokeObjectURL(url);
      }
      return { kind: "downloaded" as const };
    },
    {
      onSuccess: async (_outcome, _action, isCurrent) => {
        if (isCurrent()) setDownloaded(true);
      },
    },
  );

  const queryErrorCode = query.error ? machineErrorCode(query.error) : null;

  return {
    invoice: query.data ?? null,
    loading: query.isPending,
    loadError: query.error
      ? queryErrorCode === "CHECKOUT_INVOICE_NOT_FOUND" || queryErrorCode === "NOT_FOUND"
        ? t("invoice.notFound")
        : t("invoice.unavailable")
      : null,
    pending: mutation.isPending,
    downloaded,
    displayedError: mutation.error ? t("errors.generic") : null,
    download: () => {
      void mutation.run({ kind: "download" });
    },
  };
}

export type InvoiceWorkspace = ReturnType<typeof useInvoiceWorkspace>;
