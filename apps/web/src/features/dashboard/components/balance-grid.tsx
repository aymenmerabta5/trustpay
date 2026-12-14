"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatWalletAmount } from "@/features/wallet/model";
import type { WalletSummary } from "@/features/wallet/queries";

export function BalanceGrid({
  summary,
  pending,
}: {
  summary: WalletSummary | undefined;
  pending: boolean;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();

  return (
    <section aria-labelledby="dashboard-balances-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="dashboard-balances-title" className="text-lg font-semibold tracking-tight">
            {t("home.balances.title")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("home.balances.description")}</p>
        </div>
        <Link
          href="/wallet"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("home.balances.open")}
        </Link>
      </div>
      {pending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-40 w-full rounded-xl" aria-busy="true" />
          ))}
        </div>
      ) : !summary || summary.wallets.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            {summary ? t("home.balances.empty") : t("home.balances.unavailable")}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {summary.wallets.map((wallet) => (
            <article
              key={wallet.walletId}
              className="relative overflow-hidden rounded-xl border border-border bg-card p-5 shadow-surface"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute -end-10 -top-10 size-28 rounded-full bg-brand-soft/70 blur-2xl"
              />
              <div className="relative flex items-start justify-between gap-3">
                <Badge variant="outline" className="bg-card font-mono">
                  {wallet.currency}
                </Badge>
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    aria-hidden
                    className="size-1.5 rounded-full bg-success"
                    data-status={wallet.status}
                  />
                  {wallet.status}
                </span>
              </div>
              <div className="relative mt-5">
                <p className="text-xs font-medium uppercase tracking-[0.1em] text-muted-foreground">
                  {t("home.balances.available")}
                </p>
                <p className="mt-1 text-2xl font-semibold tracking-tight">
                  <bdi>{formatWalletAmount(wallet.availableMinor, wallet.currency, locale)}</bdi>
                </p>
              </div>
              <div className="relative mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="size-3.5" aria-hidden />
                  {t("home.balances.held")}
                </span>
                <span>
                  <bdi>{formatWalletAmount(wallet.heldMinor, wallet.currency, locale)}</bdi>
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
