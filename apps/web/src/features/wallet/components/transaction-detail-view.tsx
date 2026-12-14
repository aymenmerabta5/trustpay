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
  const t = useTranslations("wallet");
  const locale = useLocale();
  const detail = model.detail;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <nav aria-label={t("detail.back")}>
        <Link
          href="/transactions"
          className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {"←"} {t("detail.back")}
        </Link>
      </nav>

      {model.loading && !detail ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : model.loadError || !detail ? (
        <Alert variant="destructive">
          <AlertTitle>{t("detail.unavailable")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{t("detail.unavailableDescription")}</span>
            <Button type="button" size="sm" variant="outline" onClick={model.refresh}>
              {t("wallet.retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle as="h1">{t(`kinds.${detail.kind}` as never)}</CardTitle>
              <Badge variant="secondary">{t("detail.completed")}</Badge>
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
                <dt className="text-sm text-muted-foreground">{t("detail.yourAmount")}</dt>
                <dd className="text-xl font-semibold" dir="ltr">
                  {detail.ownAmountMinor >= 0 ? "+" : ""}
                  {formatWalletAmount(detail.ownAmountMinor, detail.currency, locale)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("detail.currency")}</dt>
                <dd className="text-xl font-semibold">{detail.currency}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("detail.reference")}</dt>
                <dd className="text-sm" dir="ltr">
                  {detail.referenceType ?? "—"}
                  {detail.referenceId ? ` · ${detail.referenceId}` : ""}
                </dd>
              </div>
            </dl>
            <div>
              <h2 className="pb-2 text-base font-semibold">{t("detail.entries")}</h2>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("detail.entryKind")}</TableHead>
                    <TableHead>{t("detail.entryWallet")}</TableHead>
                    <TableHead className="text-end">{t("detail.entryAmount")}</TableHead>
                    <TableHead className="text-end">{t("detail.balanceAfter")}</TableHead>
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
                            {t("detail.yours")}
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
