"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Landmark } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AdminOverview } from "../queries";
import { formatWalletAmount } from "../model";

const SYSTEM_KIND_KEYS = new Set(["clearing", "fee_revenue", "escrow", "lab_funding", "system"]);

export function SystemWallets({ data }: { data: AdminOverview }): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const locale = useLocale();
  const rows = data.systemWallets.filter(
    (wallet) => wallet.balanceMinor !== 0 || wallet.heldMinor !== 0,
  );

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle as="h2">{t("systemWallets.title")}</CardTitle>
        <CardDescription>{t("systemWallets.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Landmark className="size-4" aria-hidden />
            </span>
            <p className="text-sm text-muted-foreground">{t("systemWallets.empty")}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((wallet) => {
              const label = SYSTEM_KIND_KEYS.has(wallet.systemKind)
                ? t(`systemWallets.${wallet.systemKind}`)
                : wallet.systemKind;
              return (
                <li
                  key={`${wallet.currency}-${wallet.systemKind}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge variant="outline" className="font-mono">
                      {wallet.currency}
                    </Badge>
                    <span className="truncate text-sm font-medium">{label}</span>
                  </div>
                  <span className="text-end">
                    <bdi
                      className={
                        wallet.balanceMinor < 0
                          ? "block text-sm font-semibold tabular-nums text-destructive"
                          : "block text-sm font-semibold tabular-nums text-foreground"
                      }
                    >
                      {formatWalletAmount(wallet.balanceMinor, wallet.currency, locale)}
                    </bdi>
                    {wallet.heldMinor !== 0 ? (
                      <span className="block text-xs text-muted-foreground">
                        {t("systemWallets.held")}{" "}
                        <bdi>{formatWalletAmount(wallet.heldMinor, wallet.currency, locale)}</bdi>
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
