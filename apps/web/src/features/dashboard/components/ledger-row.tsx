"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatWalletAmount } from "@/features/wallet/model";
import type { HistoryEntry } from "@/features/wallet/queries";
import { entryKindKey, entryReference, formatEntryTime, prettyKind } from "../model";

export function LedgerRow({ entry }: { entry: HistoryEntry }): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const inflow = entry.amountMinor > 0;
  const translationKey = entryKindKey(entry.kind);
  const label = translationKey ? t(translationKey) : prettyKind(entry.kind);

  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 border-t border-border/70 px-4 py-2.5 sm:px-5">
      <span
        className={cn(
          "flex size-8 items-center justify-center rounded-lg",
          inflow ? "bg-success/10 text-success" : "bg-warning/10 text-warning",
        )}
      >
        {inflow ? (
          <ArrowDownLeft className="size-3.5 rtl:-scale-x-100" aria-hidden />
        ) : (
          <ArrowUpRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        )}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold leading-5 text-foreground">{label}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-4 text-muted-foreground">
          <span>{t("home.daylight.entryWallet", { currency: entry.currency })}</span>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1">
            {t("home.daylight.referenceLabel")}
            <bdi className="font-mono">{entryReference(entry)}</bdi>
          </span>
          <span aria-hidden>·</span>
          <span className="font-mono">{formatEntryTime(entry.createdAt, locale)}</span>
        </p>
      </div>
      <bdi
        className={cn(
          "text-xs font-semibold tabular-nums",
          inflow ? "text-success" : "text-foreground",
        )}
      >
        {inflow ? "+" : "−"}
        {formatWalletAmount(Math.abs(entry.amountMinor), entry.currency, locale)}
      </bdi>
    </li>
  );
}
