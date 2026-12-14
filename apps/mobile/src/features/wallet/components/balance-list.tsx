"use client";
import type * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatWalletAmount } from "../model";
import type { WalletBalance } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

interface BalanceListProps {
  wallets: WalletBalance[];
  loading: boolean;
  loadError: boolean;
  t: WalletTranslator;
  locale: string;
}

export function BalanceList({
  wallets,
  loading,
  loadError,
  t,
  locale,
}: BalanceListProps): React.JSX.Element {
  if (loading && wallets.length === 0) {
    return (
      <>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </>
    );
  }
  if (wallets.length === 0) {
    return loadError ? (
      <></>
    ) : (
      <Text className="text-sm text-muted-foreground">{t("wallet.noWallets")}</Text>
    );
  }
  return (
    <>
      {wallets.map((balance) => (
        <Card key={balance.walletId}>
          <CardHeader>
            <CardTitle>{balance.currency}</CardTitle>
            <CardDescription>
              {t("wallet.available")}:{" "}
              {formatWalletAmount(balance.availableMinor, balance.currency, locale)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Text className="text-sm text-muted-foreground">
              {t("wallet.balance")}:{" "}
              {formatWalletAmount(balance.balanceMinor, balance.currency, locale)} ·{" "}
              {t("wallet.held")}: {formatWalletAmount(balance.heldMinor, balance.currency, locale)}
            </Text>
          </CardContent>
        </Card>
      ))}
    </>
  );
}
