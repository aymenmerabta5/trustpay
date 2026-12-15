"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDownLeft, ArrowUpRight, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  authLedgerBalances,
  authLedgerEntries,
  formatAuthLedgerAmount,
} from "../auth-ledger-sample";

/**
 * The illustration that sits beside the sign-in and sign-up forms: a simulated
 * wallet receipt on the brand surface. It is presentational and uses static
 * sample amounts only.
 */
export function AuthLedgerPanel({
  title,
  description,
}: {
  title: string;
  description: string;
}): React.JSX.Element {
  const t = useTranslations("trustpay.marketing");
  const locale = useLocale();
  return (
    <section
      aria-labelledby="auth-ledger-title"
      className="relative min-w-0 overflow-hidden rounded-[1.75rem] bg-brand px-5 py-7 text-brand-foreground shadow-popover motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-700 motion-safe:fill-mode-both sm:px-8 sm:py-9 lg:px-9 lg:py-10"
    >
      <h2
        id="auth-ledger-title"
        className="max-w-[24ch] text-2xl font-semibold leading-[1.15] tracking-[-0.025em] text-balance sm:text-[1.75rem]"
      >
        {title}
      </h2>
      <p className="mt-3 max-w-[44ch] text-sm leading-6 text-brand-foreground">{description}</p>

      <div className="relative mt-7 sm:mt-8">
        <div
          aria-hidden
          className="absolute inset-x-8 -top-3 hidden h-24 rounded-t-xl border border-border bg-card/60 sm:block"
        />
        <div
          aria-hidden
          className="absolute inset-x-4 -top-1.5 hidden h-24 rounded-t-xl border border-border bg-card sm:block"
        />
        <figure className="relative overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-modal">
          <div className="px-5 pb-4 pt-5">
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-xs font-medium text-muted-foreground">
                {t("walletPreview.title")}
              </p>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand/20 bg-brand-soft px-2 py-0.5 text-[11px] font-medium leading-5 text-brand">
                <ShieldCheck className="size-3" aria-hidden />
                {t("walletPreview.simulated")}
              </span>
            </div>
            <p className="mt-4 text-[11px] text-muted-foreground">{t("walletPreview.available")}</p>
            <p
              dir="ltr"
              className="mt-1 text-[2rem] font-semibold leading-none tracking-tight tabular-nums sm:text-[2.25rem]"
            >
              {formatAuthLedgerAmount(
                authLedgerBalances[0].value,
                authLedgerBalances[0].currency,
                locale,
              )}
            </p>
            <dl className="mt-5 hidden grid-cols-3 gap-2 sm:grid">
              {authLedgerBalances.map((balance) => (
                <div
                  key={balance.currency}
                  className="min-w-0 rounded-lg border border-border bg-background/60 px-2.5 py-2"
                >
                  <dt className="text-[11px] leading-4 text-muted-foreground">
                    {balance.currency}
                  </dt>
                  <dd
                    dir="ltr"
                    className="mt-0.5 truncate text-xs font-medium tabular-nums"
                    title={formatAuthLedgerAmount(balance.value, balance.currency, locale)}
                  >
                    {formatAuthLedgerAmount(balance.value, balance.currency, locale)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <ul className="hidden border-t border-border sm:block">
            {authLedgerEntries.map((entry) => {
              const incoming = entry.direction === "in";
              const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
              return (
                <li
                  key={entry.id}
                  className="flex items-center gap-3 border-b border-border/60 px-5 py-2.5 last:border-b-0"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border border-border bg-background text-muted-foreground">
                    <Icon className="size-3.5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{t(`walletPreview.${entry.id}`)}</p>
                    <p
                      className={cn(
                        "truncate text-[11px]",
                        entry.status === "pending" ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {t(`walletPreview.${entry.status}`)}
                    </p>
                  </div>
                  <p
                    dir="ltr"
                    className={cn(
                      "shrink-0 text-xs font-medium tabular-nums",
                      incoming ? "text-success" : "text-card-foreground",
                    )}
                  >
                    {incoming ? "+" : "−"}
                    {formatAuthLedgerAmount(entry.value, "DZD", locale)}
                  </p>
                </li>
              );
            })}
          </ul>

          <div className="relative">
            <span
              aria-hidden
              className="absolute -start-1.5 -top-1.5 size-3.5 rounded-full bg-brand"
            />
            <span
              aria-hidden
              className="absolute -end-1.5 -top-1.5 size-3.5 rounded-full bg-brand"
            />
            <p className="flex items-start gap-2 border-t border-dashed border-border bg-muted/40 px-5 py-3 text-[11px] leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden />
              {t("closingNote")}
            </p>
          </div>
        </figure>
      </div>
    </section>
  );
}
