"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinor, type CheckoutSessionItem } from "../models";

export function CheckoutReceipt({ session }: { session: CheckoutSessionItem }): React.JSX.Element {
  const t = useTranslations("checkout");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("pay.paidTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Badge variant="secondary" className="w-fit">
          {t("pay.paidDescription")}
        </Badge>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t("receipt.amount")}</dt>
            <dd>{formatMinor(session.amountMinor, session.currency)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("receipt.fee")}</dt>
            <dd>{formatMinor(session.feeMinor, session.currency)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("receipt.net")}</dt>
            <dd>{formatMinor(session.netMinor, session.currency)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("receipt.reference")}</dt>
            <dd className="break-all">
              <code dir="ltr">{session.ledgerTransactionId ?? session.id}</code>
            </dd>
          </div>
        </dl>
        {session.invoiceId ? (
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/invoices/${session.invoiceId}`}
              className="inline-flex h-10 items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              {t("pay.viewInvoice")}
            </Link>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
