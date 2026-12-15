"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ReceiptText } from "lucide-react";
import { formatWalletAmount } from "@/features/wallet/model";
import type { HistoryEntry, WalletActivity } from "@/features/wallet/queries";
import { formatEntryDay } from "../model";
import { LedgerRow } from "./ledger-row";

export function ActivityLedger({
  entries,
  activity,
  currency,
  pending,
  unavailable,
}: {
  entries: readonly HistoryEntry[];
  activity: WalletActivity | undefined;
  currency: string;
  pending: boolean;
  unavailable: boolean;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const latestDay = entries[0] ? formatEntryDay(entries[0].createdAt, locale) : null;

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-surface">
      <header className="flex items-center justify-between gap-3 px-4 pb-2 pt-4 sm:px-5">
        <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
          {t("home.daylight.activityTitle")}
        </h2>
        <Link
          href="/transactions"
          className="text-[11px] font-semibold text-brand underline decoration-brand/40 underline-offset-[3px] hover:decoration-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("home.daylight.seeAll")}
        </Link>
      </header>
      <p className="px-4 pb-2 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground sm:px-5">
        {latestDay ?? t("home.daylight.latestDayEmpty")}
      </p>

      {pending ? (
        <div className="space-y-px" aria-busy="true">
          {[0, 1, 2, 3].map((index) => (
            <div
              key={index}
              className="flex items-center gap-3 border-t border-border/70 px-4 py-3 sm:px-5"
            >
              <span className="size-8 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
              <span className="h-3 flex-1 animate-pulse rounded bg-muted motion-reduce:animate-none" />
              <span className="h-3 w-16 animate-pulse rounded bg-muted motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      ) : unavailable ? (
        <p className="border-t border-border/70 px-4 py-8 text-center text-xs leading-5 text-muted-foreground sm:px-5">
          {t("home.daylight.activityUnavailable")}
        </p>
      ) : entries.length === 0 ? (
        <div className="flex flex-col items-center gap-2 border-t border-border/70 px-4 py-9 text-center">
          <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <ReceiptText className="size-4" aria-hidden />
          </span>
          <p className="text-sm font-medium text-foreground">{t("home.daylight.noActivity")}</p>
          <p className="max-w-[34ch] text-xs leading-5 text-muted-foreground">
            {t("home.daylight.noActivityDescription")}
          </p>
        </div>
      ) : (
        <ul>
          {entries.map((entry) => (
            <LedgerRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-muted/40 px-4 py-2.5 text-[10px] text-muted-foreground sm:px-5">
        <span>
          {t("home.daylight.movement", { currency })}
          <span aria-hidden> · </span>
          {t("home.daylight.days", { days: 30 })}
        </span>
        {activity ? (
          <span className="font-mono tabular-nums">
            <span className="text-success">
              +
              {t("home.daylight.in", {
                amount: formatWalletAmount(activity.totalInflowMinor, currency, locale),
              })}
            </span>
            <span aria-hidden> · </span>
            <span>
              {t("home.daylight.out", {
                amount: formatWalletAmount(activity.totalOutflowMinor, currency, locale),
              })}
            </span>
          </span>
        ) : null}
      </div>
    </section>
  );
}
