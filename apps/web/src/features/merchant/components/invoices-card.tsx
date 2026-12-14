"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { Invoice } from "../queries";
import { InvoiceRow } from "./invoice-row";

interface InvoicesCardProps {
  invoices: Invoice[];
  canPayInvoice(invoice: Invoice): boolean;
  pending: boolean;
  error: string | null;
  onCreate(): void;
  onIssue(invoiceId: string): void;
  onVoid(invoiceId: string): void;
  onPay(invoiceId: string): void;
}

export function InvoicesCard({
  invoices,
  canPayInvoice,
  pending,
  error,
  onCreate,
  onIssue,
  onVoid,
  onPay,
}: InvoicesCardProps): React.JSX.Element {
  const t = useTranslations("merchant");

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle as="h2">{t("invoices.title")}</CardTitle>
            <CardDescription>{t("invoices.description")}</CardDescription>
          </div>
          <Button type="button" disabled={pending} onClick={onCreate}>
            {t("invoices.create")}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>{t("dialogs.errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {invoices.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("invoices.empty")}</EmptyTitle>
              <EmptyDescription>{t("invoices.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul>
            {invoices.map((invoice) => (
              <InvoiceRow
                key={invoice.id}
                invoice={invoice}
                canPay={canPayInvoice(invoice)}
                pending={pending}
                onIssue={onIssue}
                onVoid={onVoid}
                onPay={onPay}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
