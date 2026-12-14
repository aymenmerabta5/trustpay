"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDownLeft, ArrowUpRight, ReceiptText } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatWalletAmount } from "@/features/wallet/model";
import type { HistoryEntry } from "@/features/wallet/queries";
import { entryKindKey, formatEntryDate, prettyKind } from "../model";

export function RecentActivity({
  entries,
  pending,
}: {
  entries: readonly HistoryEntry[];
  pending: boolean;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();

  return (
    <Card className="min-w-0">
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <CardTitle as="h2">{t("home.recent.title")}</CardTitle>
          <CardDescription>{t("home.recent.description")}</CardDescription>
        </div>
        <Link
          href="/transactions"
          className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("home.recent.viewAll")}
        </Link>
      </CardHeader>
      <CardContent>
        {pending ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} className="h-12 w-full" aria-busy="true" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <ReceiptText className="size-4" aria-hidden />
            </span>
            <p className="text-sm text-muted-foreground">{t("home.recent.empty")}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((entry) => {
              const inflow = entry.amountMinor > 0;
              const translationKey = entryKindKey(entry.kind);
              const label = translationKey ? t(translationKey) : prettyKind(entry.kind);
              return (
                <li key={entry.id} className="flex items-center gap-3 py-3">
                  <span
                    className={
                      inflow
                        ? "flex size-9 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success"
                        : "flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                    }
                  >
                    {inflow ? (
                      <ArrowDownLeft className="size-4" aria-hidden />
                    ) : (
                      <ArrowUpRight className="size-4" aria-hidden />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatEntryDate(entry.createdAt, locale)}
                    </p>
                  </div>
                  <bdi
                    className={
                      inflow
                        ? "shrink-0 text-sm font-semibold tabular-nums text-success"
                        : "shrink-0 text-sm font-semibold tabular-nums text-foreground"
                    }
                  >
                    {inflow ? "+" : "−"}
                    {formatWalletAmount(Math.abs(entry.amountMinor), entry.currency, locale)}
                  </bdi>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
