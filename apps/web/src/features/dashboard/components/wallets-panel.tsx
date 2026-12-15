"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { formatWalletAmount } from "@/features/wallet/model";
import type { WalletBalance } from "@/features/wallet/queries";
import { formatMoneyNumber } from "../model";

function currencyTone(currency: string): string {
  if (currency === "DZD") return "bg-brand-soft text-brand";
  if (currency === "USD") return "bg-accent text-accent-foreground";
  return "bg-muted text-muted-foreground";
}

export function WalletsPanel({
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

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-surface">
      <header className="flex items-center justify-between gap-3 px-4 pb-1.5 pt-3.5">
        <h2 className="text-xs font-semibold tracking-[-0.005em] text-foreground">
          {t("home.daylight.walletsTitle")}
        </h2>
        <Link
          href="/wallet"
          className="text-[10px] font-semibold text-brand underline decoration-brand/40 underline-offset-[3px] hover:decoration-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("home.daylight.manage")}
        </Link>
      </header>
      {pending && wallets.length === 0 ? (
        <div className="space-y-2 px-4 pb-4 pt-2" aria-busy="true">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="h-10 animate-pulse rounded-lg bg-muted motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : wallets.length === 0 ? (
        <p className="px-4 pb-4 pt-1 text-xs leading-5 text-muted-foreground">
          {unavailable ? t("home.daylight.balancesUnavailable") : t("home.daylight.noWallets")}
        </p>
      ) : (
        <ul>
          {wallets.map((wallet) => {
            const active = wallet.currency === selectedCurrency;
            return (
              <li key={wallet.walletId} className="border-t border-border/70">
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(wallet.currency)}
                  className={cn(
                    "grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2.5 px-4 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    active ? "bg-brand-soft/55" : "hover:bg-muted/60",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-8 items-center justify-center rounded-lg font-mono text-[9px] font-medium",
                      currencyTone(wallet.currency),
                    )}
                  >
                    {wallet.currency}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-foreground">
                      {t("home.daylight.walletName", { currency: wallet.currency })}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[9px] text-muted-foreground">
                      {t("home.daylight.walletMeta", {
                        held: formatWalletAmount(wallet.heldMinor, wallet.currency, locale),
                      })}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] font-medium tabular-nums text-foreground">
                    {formatMoneyNumber(wallet.availableMinor, wallet.currency, locale)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
