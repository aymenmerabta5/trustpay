"use client";
import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatWalletAmount, formatWalletDate } from "../model";
import type { TransactionDetailModel } from "../use-transaction-detail";

export function TransactionDetailView(model: TransactionDetailModel): React.JSX.Element {
  const t = useTranslations("detail");
  const tKinds = useTranslations("kinds");
  const tWallet = useTranslations("wallet");
  const locale = useLocale();
  const detail = model.detail;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <nav aria-label={t("back")}>
        <Link
          href="/transactions"
          className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {"←"} {t("back")}
        </Link>
      </nav>

      {model.loading && !detail ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : model.loadError || !detail ? (
        <Alert variant="destructive">
          <AlertTitle>{t("unavailable")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{t("unavailableDescription")}</span>
            <Button type="button" size="sm" variant="outline" onClick={model.refresh}>
              {tWallet("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle as="h1">{tKinds(detail.kind as never)}</CardTitle>
              <Badge variant="secondary">{t("completed")}</Badge>
            </div>
            <CardDescription>
              {formatWalletDate(detail.createdAt, locale)}
              {" · "}
              <code dir="ltr">{detail.transactionId}</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <dl className="grid gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-muted-foreground">{t("yourAmount")}</dt>
                <dd className="text-xl font-semibold" dir="ltr">
                  {detail.ownAmountMinor >= 0 ? "+" : ""}
                  {formatWalletAmount(detail.ownAmountMinor, detail.currency, locale)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("currency")}</dt>
                <dd className="text-xl font-semibold">{detail.currency}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("reference")}</dt>
                <dd className="text-sm" dir="ltr">
                  {detail.referenceType ?? "—"}
                  {detail.referenceId ? ` · ${detail.referenceId}` : ""}
                </dd>
              </div>
            </dl>
            <div>
              <h2 className="pb-2 text-base font-semibold">{t("entries")}</h2>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("entryKind")}</TableHead>
                    <TableHead>{t("entryWallet")}</TableHead>
                    <TableHead className="text-end">{t("entryAmount")}</TableHead>
                    <TableHead className="text-end">{t("balanceAfter")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detail.entries.map((entry) => (
                    <TableRow key={entry.id} data-own={entry.isOwn || undefined}>
                      <TableCell>{entry.entryKind}</TableCell>
                      <TableCell>
                        <code dir="ltr" className="break-all text-xs">
                          {entry.walletId}
                        </code>
                        {entry.isOwn ? (
                          <Badge variant="outline" className="ms-2">
                            {t("yours")}
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-end" dir="ltr">
                        {formatWalletAmount(entry.amountMinor, entry.currency, locale)}
                      </TableCell>
                      <TableCell className="text-end" dir="ltr">
                        {formatWalletAmount(entry.balanceAfterMinor, entry.currency, locale)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
