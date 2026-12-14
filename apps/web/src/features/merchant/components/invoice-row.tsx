"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMerchantAmount, formatMerchantDate } from "../model";
import type { Invoice } from "../queries";

interface InvoiceRowProps {
  invoice: Invoice;
  canPay: boolean;
  pending: boolean;
  onIssue(invoiceId: string): void;
  onVoid(invoiceId: string): void;
  onPay(invoiceId: string): void;
}

export function InvoiceRow({
  invoice,
  canPay,
  pending,
  onIssue,
  onVoid,
  onPay,
}: InvoiceRowProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const locale = useLocale();
  const payer = invoice.payerEmail ?? invoice.payerUserId ?? t("invoices.openPayer");
  const statusLabel =
    invoice.status === "draft"
      ? t("invoices.statusDraft")
      : invoice.status === "issued"
        ? t("invoices.statusIssued")
        : invoice.status === "paid"
          ? t("invoices.statusPaid")
          : invoice.status === "voided"
            ? t("invoices.statusVoided")
            : invoice.status === "processing"
              ? t("invoices.statusProcessing")
              : invoice.status;

  return (
    <li className="flex flex-col gap-2 border-b py-4 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <span className="font-medium" dir="ltr">
            {invoice.number}
          </span>
          <span className="text-sm text-muted-foreground">
            {t("invoices.payer")}: <span dir="ltr">{payer}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {formatMerchantDate(invoice.createdAt, locale)}
            {invoice.dueAt
              ? ` · ${t("invoices.due")}: ${formatMerchantDate(invoice.dueAt, locale)}`
              : ""}
          </span>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="font-semibold tracking-tight">
            {formatMerchantAmount(invoice.amountMinor, invoice.currency, locale)}
          </span>
          <Badge variant="secondary">{statusLabel}</Badge>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("invoices.fee")}: {formatMerchantAmount(invoice.feeMinor, invoice.currency, locale)} ·{" "}
        {t("invoices.net")}: {formatMerchantAmount(invoice.netMinor, invoice.currency, locale)}
      </p>
      <div className="flex flex-wrap gap-2">
        {invoice.status === "draft" ? (
          <Button type="button" size="sm" disabled={pending} onClick={() => onIssue(invoice.id)}>
            {t("invoices.issue")}
          </Button>
        ) : null}
        {canPay ? (
          <Button type="button" size="sm" disabled={pending} onClick={() => onPay(invoice.id)}>
            {t("invoices.pay")}
          </Button>
        ) : null}
        {invoice.status === "draft" || invoice.status === "issued" ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => onVoid(invoice.id)}
          >
            {t("invoices.void")}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
