"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { CalendarClock } from "lucide-react";
import { formatWalletAmount } from "@/features/wallet/model";
import type { RecurringItem } from "@/features/lifecycle/models";
import { formatUpcomingDate } from "../model";

export function UpcomingPanel({
  items,
  pending,
  unavailable,
}: {
  items: readonly RecurringItem[];
  pending: boolean;
  unavailable: boolean;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();

  return (
    <section className="rounded-2xl border border-border bg-card px-4 pb-3.5 pt-3.5 shadow-surface">
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold tracking-[-0.005em] text-foreground">
          {t("home.daylight.upcomingTitle")}
        </h2>
        <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-muted-foreground">
          {t("home.daylight.upcomingWindow")}
        </span>
      </header>

      {pending ? (
        <div className="mt-3 space-y-2" aria-busy="true">
          <div className="h-9 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
          <div className="h-3 w-40 animate-pulse rounded bg-muted motion-reduce:animate-none" />
        </div>
      ) : unavailable ? (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {t("home.daylight.upcomingUnavailable")}
        </p>
      ) : items.length === 0 ? (
        <div className="mt-3 flex items-start gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-brand">
            <CalendarClock className="size-3.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">
              {t("home.daylight.upcomingEmpty")}
            </p>
            <p className="mt-1 text-[10px] leading-4 text-muted-foreground">
              {t("home.daylight.upcomingEmptyDescription")}
            </p>
          </div>
        </div>
      ) : (
        <ul className="mt-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2.5 border-t border-border/70 py-2 first:border-t-0"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <CalendarClock className="size-3.5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">
                  {t("home.daylight.upcomingItem", { currency: item.currency })}
                </p>
                <p className="mt-0.5 font-mono text-[9px] text-muted-foreground">
                  {item.nextRunAt
                    ? t("home.daylight.upcomingItemMeta", {
                        date: formatUpcomingDate(item.nextRunAt, locale),
                      })
                    : null}
                </p>
              </div>
              <bdi className="font-mono text-[10px] font-medium tabular-nums text-foreground">
                {formatWalletAmount(item.amountMinor, item.currency, locale)}
              </bdi>
            </li>
          ))}
        </ul>
      )}

      <Link
        href="/recurring"
        className="mt-2 inline-flex text-[10px] font-semibold text-brand underline decoration-brand/40 underline-offset-[3px] hover:decoration-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {items.length > 0 ? t("home.daylight.upcomingManage") : t("home.daylight.upcomingSetup")}
      </Link>
    </section>
  );
}
