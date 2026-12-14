"use client";

import { useState } from "react";
import { usePdf } from "@repo/pdf/client/usePdf";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { buildInvoicePdfData, machineErrorCode } from "./models";
import { useInvoice } from "./queries";

const ERROR_KEYS: Record<string, string> = {
  CHECKOUT_INVOICE_NOT_FOUND: "invoiceNotFound",
  CHECKOUT_FORBIDDEN: "invoiceForbidden",
  NOT_FOUND: "invoiceNotFound",
  FORBIDDEN: "invoiceForbidden",
};

/** Buyer invoice view: reads via the frozen merchant invoice contract and
 *  downloads the A11 invoice PDF template with the exposed invoice data. */
export function useInvoiceWorkspace(invoiceId: string) {
  const t = useTranslations("checkout");
  const query = useInvoice(invoiceId);
  const [downloaded, setDownloaded] = useState(false);
  const pdf = usePdf();

  const mutation = useAuthOwnedMutation(
    async () => {
      const invoice = query.data;
      if (!invoice) return { kind: "no-invoice" as const };
      await pdf.generate({
        template: "invoice",
        data: buildInvoicePdfData(invoice, t("invoice.merchant")),
        fileName: `trustpay-invoice-${invoice.number}.pdf`,
      });
      return { kind: "downloaded" as const };
    },
    {
      onSuccess: async (_outcome, _action, isCurrent) => {
        if (isCurrent()) setDownloaded(true);
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? ERROR_KEYS[errorCode] : undefined;
  const queryErrorCode = query.error ? machineErrorCode(query.error) : null;

  return {
    invoice: query.data ?? null,
    loading: query.isPending,
    loadError: query.error
      ? queryErrorCode === "CHECKOUT_INVOICE_NOT_FOUND" || queryErrorCode === "NOT_FOUND"
        ? t("invoice.notFound")
        : t("invoice.unavailable")
      : null,
    pending: mutation.isPending || pdf.loading,
    downloaded,
    displayedError: errorKey
      ? t(`errors.${errorKey}`)
      : mutation.error
        ? t("errors.generic")
        : null,
    download: () => {
      void mutation.run({ kind: "download" });
    },
  };
}

export type InvoiceWorkspace = ReturnType<typeof useInvoiceWorkspace>;
