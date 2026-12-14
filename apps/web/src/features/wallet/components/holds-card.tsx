"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { formatWalletAmount, formatWalletDate } from "../model";
import type { WalletHold } from "../queries";

export function HoldsCard({ holds }: { holds: WalletHold[] }): React.JSX.Element {
  const t = useTranslations("wallet");
  const locale = useLocale();
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("holds.title")}</CardTitle>
        <CardDescription>{t("holds.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {holds.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("holds.empty")}</EmptyTitle>
              <EmptyDescription>{t("holds.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex flex-col gap-3">
            {holds.map((hold) => (
              <li
                key={hold.id}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3 last:border-0"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{hold.reason}</span>
                  <span className="text-sm text-muted-foreground">
                    {formatWalletDate(hold.createdAt, locale)}
                    {hold.expiresAt
                      ? ` · ${t("holds.expires")} ${formatWalletDate(hold.expiresAt, locale)}`
                      : ""}
                  </span>
                </div>
                <span className="font-medium">
                  {formatWalletAmount(hold.amountMinor, hold.currency, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
