"use client";

import type * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { formatCalendarDay, greetingPeriod } from "../model";

export function DashboardHeader({
  name,
  walletCount,
  today,
  hour,
  pending,
}: {
  name: string;
  walletCount: number;
  today: string;
  hour: number;
  pending: boolean;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const displayName = name.trim() || t("userFallback");
  const period = greetingPeriod(hour);

  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          {t("home.daylight.kicker")}
        </p>
        {pending ? (
          <div
            className="mt-2 h-8 w-64 animate-pulse rounded-lg bg-muted motion-reduce:animate-none"
            aria-busy="true"
          />
        ) : (
          <h1 className="mt-1.5 text-[1.7rem] font-semibold leading-none tracking-[-0.035em] text-foreground sm:text-[2rem]">
            {t(`home.daylight.greeting.${period}`, { name: displayName })}
          </h1>
        )}
        <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-muted-foreground">
          <span>{formatCalendarDay(today, locale)}</span>
          <span aria-hidden>·</span>
          <span>{t("home.daylight.walletCount", { count: walletCount })}</span>
        </p>
      </div>
      <Link
        href="/transactions"
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border border-border bg-card px-3.5 text-xs font-semibold text-foreground shadow-control transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Download className="size-3.5 text-brand" aria-hidden />
        {t("home.daylight.statements")}
      </Link>
    </header>
  );
}
