"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DASHBOARD_RANGES, rangeTranslationKey, type DashboardRange } from "../model";

export function ActivityControls({
  range,
  onRangeChange,
  currencies,
  currency,
  onCurrencyChange,
}: {
  range: DashboardRange;
  onRangeChange: (range: DashboardRange) => void;
  currencies: readonly string[];
  currency: string;
  onCurrencyChange: (currency: string) => void;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const options = currencies.map((code) => ({ label: code, value: code }));

  return (
    <div className="flex flex-wrap items-center gap-2">
      {currencies.length > 1 ? (
        <Select items={options} value={currency} onValueChange={onCurrencyChange}>
          <SelectTrigger className="h-9 w-24" aria-label={t("home.activity.currency")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      <div className="inline-flex rounded-lg border border-border bg-muted p-1">
        {DASHBOARD_RANGES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={range === option}
            onClick={() => onRangeChange(option)}
            className={
              range === option
                ? "rounded-md bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-control"
                : "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            }
          >
            {t(rangeTranslationKey(option))}
          </button>
        ))}
      </div>
    </div>
  );
}
