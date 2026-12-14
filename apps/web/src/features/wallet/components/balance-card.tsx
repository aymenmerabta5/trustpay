"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatWalletAmount } from "../model";
import type { WalletBalance } from "../queries";

export function BalanceCard({ balance }: { balance: WalletBalance }): React.JSX.Element {
  const t = useTranslations("wallet");
  const locale = useLocale();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle as="h2" className="text-base">
          {balance.currency}
        </CardTitle>
        <CardDescription>{t("wallet.available")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <p className="text-2xl font-semibold tracking-tight">
          {formatWalletAmount(balance.availableMinor, balance.currency, locale)}
        </p>
        <p className="text-sm text-muted-foreground">
          {t("wallet.balance")}:{" "}
          {formatWalletAmount(balance.balanceMinor, balance.currency, locale)}
          {" · "}
          {t("wallet.held")}: {formatWalletAmount(balance.heldMinor, balance.currency, locale)}
        </p>
      </CardContent>
    </Card>
  );
}
