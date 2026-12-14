"use client";
import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatWalletAmount } from "../model";
import type { WalletSummaryModel } from "../use-wallet-summary";

export function DashboardWalletCardView(model: WalletSummaryModel): React.JSX.Element {
  const t = useTranslations("wallet");
  const locale = useLocale();

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle as="h2">{t("dashboard.title")}</CardTitle>
          <CardDescription>{t("dashboard.description")}</CardDescription>
        </div>
        <Link href="/wallet" className={buttonVariants({ size: "sm", variant: "outline" })}>
          {t("dashboard.openWallet")}
        </Link>
      </CardHeader>
      <CardContent>
        {model.loading ? (
          <Skeleton className="h-16 w-full" aria-busy="true" />
        ) : model.loadError || !model.summary ? (
          <p className="text-sm text-muted-foreground">{t("dashboard.unavailable")}</p>
        ) : model.summary.wallets.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("dashboard.empty")}</p>
        ) : (
          <dl className="grid gap-3 sm:grid-cols-3">
            {model.summary.wallets.map((wallet) => (
              <div key={wallet.walletId} className="flex flex-col">
                <dt className="text-sm text-muted-foreground">{wallet.currency}</dt>
                <dd className="text-lg font-semibold">
                  {formatWalletAmount(wallet.availableMinor, wallet.currency, locale)}
                </dd>
                <dd className="text-xs text-muted-foreground">
                  {t("dashboard.held")}{" "}
                  {formatWalletAmount(wallet.heldMinor, wallet.currency, locale)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
