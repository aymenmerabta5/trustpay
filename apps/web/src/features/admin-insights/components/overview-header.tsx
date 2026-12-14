"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AdminRange } from "../model";
import { ADMIN_RANGES } from "../model";
import { formatOverviewTime } from "../model";

export function OverviewHeader({
  days,
  onDaysChange,
  currency,
  currencies,
  onCurrencyChange,
  updatedAt,
  fetching,
  onRefresh,
}: {
  days: AdminRange;
  onDaysChange: (range: AdminRange) => void;
  currency: string;
  currencies: readonly string[];
  onCurrencyChange: (currency: string) => void;
  updatedAt: string | null;
  fetching: boolean;
  onRefresh: () => void;
}): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const locale = useLocale();
  const activeCurrencies = currencies.length > 0 ? currencies : [currency];
  const currencyOptions = activeCurrencies.map((code) => ({ label: code, value: code }));

  return (
    <header className="flex flex-col gap-5">
      <div className="flex flex-col items-start gap-3">
        <Badge variant="secondary" className="bg-brand-soft text-brand">
          {t("badge")}
        </Badge>
        <div className="flex flex-col gap-2">
          <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
            {t("title")}
          </h1>
          <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            {t("description")}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">{t("period")}</span>
            <div className="inline-flex rounded-lg border border-border bg-muted p-1">
              {ADMIN_RANGES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={days === option}
                  onClick={() => onDaysChange(option)}
                  className={
                    days === option
                      ? "rounded-md bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-control"
                      : "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                  }
                >
                  {t(`days${option}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">{t("currency")}</span>
            <Select items={currencyOptions} value={currency} onValueChange={onCurrencyChange}>
              <SelectTrigger className="h-10 w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {currencyOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {updatedAt ? (
            <span className="text-xs text-muted-foreground">
              {t("updated", { time: formatOverviewTime(updatedAt, locale) })}
            </span>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={onRefresh} disabled={fetching}>
            <RefreshCw aria-hidden className={fetching ? "motion-safe:animate-spin" : undefined} />
            {t("refresh")}
          </Button>
        </div>
      </div>
    </header>
  );
}
