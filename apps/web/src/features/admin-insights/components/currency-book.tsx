"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AdminOverview, AdminOverviewCurrencyBook } from "../queries";
import { formatWalletAmount } from "../model";

function Metric({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-sm font-medium tabular-nums">
        <bdi>{value}</bdi>
      </p>
    </div>
  );
}

function Row({
  row,
  selected,
}: {
  row: AdminOverviewCurrencyBook;
  selected: boolean;
}): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const locale = useLocale();
  return (
    <div
      className={
        selected
          ? "grid grid-cols-2 gap-4 rounded-lg bg-brand-soft/40 p-3 sm:grid-cols-[72px_repeat(4,minmax(0,1fr))] sm:items-center"
          : "grid grid-cols-2 gap-4 rounded-lg p-3 sm:grid-cols-[72px_repeat(4,minmax(0,1fr))] sm:items-center"
      }
    >
      <div className="col-span-2 sm:col-span-1">
        <Badge variant={selected ? "default" : "outline"} className="font-mono">
          {row.currency}
        </Badge>
      </div>
      <Metric
        label={t("currencyBook.volume")}
        value={formatWalletAmount(row.volumeMinor, row.currency, locale)}
      />
      <Metric
        label={t("currencyBook.fees")}
        value={formatWalletAmount(row.feesMinor, row.currency, locale)}
      />
      <Metric
        label={t("currencyBook.balance")}
        value={formatWalletAmount(row.walletBalanceMinor, row.currency, locale)}
      />
      <Metric
        label={t("currencyBook.held")}
        value={formatWalletAmount(row.heldMinor, row.currency, locale)}
      />
    </div>
  );
}

export function CurrencyBook({ data }: { data: AdminOverview }): React.JSX.Element {
  const t = useTranslations("adminInsights");
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle as="h2">{t("currencyBook.title")}</CardTitle>
        <CardDescription>{t("currencyBook.description")}</CardDescription>
      </CardHeader>
      <CardContent className="px-2 sm:px-3">
        {data.currencies.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {t("currencyBook.empty")}
          </p>
        ) : (
          <>
            <div className="hidden gap-4 px-3 pb-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[72px_repeat(4,minmax(0,1fr))]">
              <span>{t("currencyBook.currency")}</span>
              <span>{t("currencyBook.volume")}</span>
              <span>{t("currencyBook.fees")}</span>
              <span>{t("currencyBook.balance")}</span>
              <span>{t("currencyBook.held")}</span>
            </div>
            <div className="divide-y divide-border">
              {data.currencies.map((row) => (
                <Row key={row.currency} row={row} selected={row.currency === data.currency} />
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
