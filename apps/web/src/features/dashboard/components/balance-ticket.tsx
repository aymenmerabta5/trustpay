"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatWalletAmount } from "@/features/wallet/model";
import type { WalletBalance } from "@/features/wallet/queries";
import { formatMoneyNumber } from "../model";
import { BalanceStub } from "./balance-stub";

export function BalanceTicket({
  wallets,
  selectedCurrency,
  onSelect,
  pending,
  unavailable,
}: {
  wallets: readonly WalletBalance[];
  selectedCurrency: string;
  onSelect(currency: string): void;
  pending: boolean;
  unavailable: boolean;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const wallet = wallets.find((item) => item.currency === selectedCurrency) ?? wallets[0];

  if (pending && !wallet) {
    return (
      <section aria-busy="true" aria-label={t("home.daylight.available")}>
        <div className="rounded-2xl bg-ticket p-6 shadow-surface">
          <div className="h-3 w-28 animate-pulse rounded bg-ticket-foreground/15 motion-reduce:animate-none" />
          <div className="mt-5 h-10 w-48 animate-pulse rounded-lg bg-ticket-foreground/15 motion-reduce:animate-none" />
          <div className="mt-7 h-3 w-40 animate-pulse rounded bg-ticket-foreground/10 motion-reduce:animate-none" />
          <div className="mt-8 grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((index) => (
              <div
                key={index}
                className="h-9 animate-pulse rounded-lg bg-ticket-foreground/10 motion-reduce:animate-none"
              />
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (!wallet) {
    return (
      <section
        aria-labelledby="dashboard-balance-title"
        className="rounded-2xl border border-border bg-card p-6 shadow-surface"
      >
        <h2 id="dashboard-balance-title" className="text-sm font-semibold">
          {t("home.daylight.available")}
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {unavailable
            ? t("home.daylight.balancesUnavailable")
            : t("home.daylight.noWalletsDescription")}
        </p>
        {unavailable ? null : (
          <Link
            href="/wallet"
            className="mt-4 inline-flex text-sm font-semibold text-brand underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("home.daylight.wallet")}
          </Link>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="dashboard-balance-title">
      <div className="relative">
        <div className="rounded-t-2xl bg-ticket p-5 text-ticket-foreground shadow-surface sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="dashboard-balance-title"
              className="text-xs font-medium text-ticket-foreground/70"
            >
              {t("home.daylight.available")}
            </h2>
            <span className="rounded-md border border-ticket-accent/35 px-2 py-1 font-mono text-[10px] leading-none tracking-[0.08em] text-ticket-accent">
              {wallet.currency}
            </span>
          </div>
          <p className="mt-4 flex items-baseline gap-2">
            <bdi className="text-[2.55rem] font-semibold leading-none tracking-[-0.045em] tabular-nums sm:text-[3rem]">
              {formatMoneyNumber(wallet.availableMinor, wallet.currency, locale)}
            </bdi>
            <span className="font-mono text-[11px] text-ticket-accent">{wallet.currency}</span>
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ticket-foreground/65">
            <span>
              <span className="font-medium text-ticket-foreground/85">
                {t("home.daylight.held")}
              </span>{" "}
              <bdi>{formatWalletAmount(wallet.heldMinor, wallet.currency, locale)}</bdi>
            </span>
          </div>
        </div>
        <BalanceStub wallets={wallets} activeCurrency={wallet.currency} onSelect={onSelect} />
      </div>
    </section>
  );
}
