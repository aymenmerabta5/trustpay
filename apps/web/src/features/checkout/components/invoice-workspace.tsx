"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { InvoiceWorkspace } from "../use-invoice";

export function InvoiceWorkspaceView(ws: InvoiceWorkspace): React.JSX.Element {
  const t = useTranslations("checkout");
  const invoice = ws.invoice;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("invoice.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("invoice.description")}
        </p>
      </header>

      {ws.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      {ws.loading && !invoice ? (
        <Skeleton className="h-40 w-full" />
      ) : ws.loadError && !invoice ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("invoice.notFound")}</EmptyTitle>
            <EmptyDescription>{ws.loadError}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : invoice ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2">{invoice.number}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Badge variant="secondary" className="w-fit">
              {invoice.status}
            </Badge>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">{t("invoice.amount")}</dt>
                <dd>{formatMinor(invoice.amountMinor, invoice.currency)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("invoice.fee")}</dt>
                <dd>{formatMinor(invoice.feeMinor, invoice.currency)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("invoice.net")}</dt>
                <dd>{formatMinor(invoice.netMinor, invoice.currency)}</dd>
              </div>
              {invoice.payerEmail ? (
                <div>
                  <dt className="text-muted-foreground">{t("invoice.payerEmail")}</dt>
                  <dd dir="auto">{invoice.payerEmail}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-muted-foreground">{t("invoice.issued")}</dt>
                <dd>
                  <time dateTime={invoice.paidAt ?? invoice.createdAt}>
                    {new Date(invoice.paidAt ?? invoice.createdAt).toLocaleString()}
                  </time>
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={ws.pending} onClick={ws.download}>
                {ws.pending ? t("invoice.downloading") : t("invoice.download")}
              </Button>
              {ws.downloaded ? (
                <p className="self-center text-sm text-muted-foreground">
                  {t("invoice.downloaded")}
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
