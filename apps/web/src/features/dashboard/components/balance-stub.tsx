"use client";

import type * as React from "react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";
import type { WalletBalance } from "@/features/wallet/queries";
import { formatMoneyNumber } from "../model";

const COLUMN_CLASS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
};

export function BalanceStub({
  wallets,
  activeCurrency,
  onSelect,
}: {
  wallets: readonly WalletBalance[];
  activeCurrency: string;
  onSelect(currency: string): void;
}): React.JSX.Element {
  const locale = useLocale();

  return (
    <div
      className={cn(
        "relative grid gap-1 rounded-b-2xl border-t border-dashed border-ticket-foreground/25 bg-ticket px-3 py-2.5",
        COLUMN_CLASS[Math.min(wallets.length, 4)] ?? "grid-cols-2 sm:grid-cols-4",
      )}
    >
      <span
        aria-hidden
        className="absolute -top-2 start-0 -ms-2 size-4 rounded-full bg-background"
      />
      <span aria-hidden className="absolute -top-2 end-0 -me-2 size-4 rounded-full bg-background" />
      {wallets.map((item) => {
        const active = item.currency === activeCurrency;
        return (
          <button
            key={item.walletId}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(item.currency)}
            className={cn(
              "min-w-0 rounded-lg px-2 py-1.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ticket-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ticket",
              active
                ? "bg-ticket-foreground/12 text-ticket-foreground"
                : "text-ticket-foreground/65 hover:bg-ticket-foreground/8 hover:text-ticket-foreground",
            )}
          >
            <span className="block font-mono text-[9px] uppercase tracking-[0.08em] opacity-75">
              {item.currency}
            </span>
            <span
              className={cn(
                "mt-1 block truncate text-xs font-semibold tabular-nums",
                active ? "text-ticket-accent" : "text-ticket-foreground",
              )}
            >
              {formatMoneyNumber(item.availableMinor, item.currency, locale)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
