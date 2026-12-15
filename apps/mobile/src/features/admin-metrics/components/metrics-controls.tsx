import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { OptionChips } from "@/features/admin-users/components/option-chips";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { ADMIN_RANGES, formatOverviewTime, type AdminRange } from "../model";

interface Option {
  value: string;
  label: string;
}

/** Period/currency segmented filters, the last update time and refresh. */
export function MetricsControls({
  t,
  locale,
  days,
  currency,
  currencyOptions,
  updatedAt,
  fetching,
  onDaysChange,
  onCurrencyChange,
  onRefresh,
}: {
  t: AdminNativeTranslate;
  locale: string;
  days: AdminRange;
  currency: string;
  currencyOptions: readonly Option[];
  updatedAt: string | null;
  fetching: boolean;
  onDaysChange: (days: AdminRange) => void;
  onCurrencyChange: (currency: string) => void;
  onRefresh: () => void;
}): React.JSX.Element {
  const periodOptions = ADMIN_RANGES.map((range) => ({
    value: String(range),
    label: t(range === 7 ? "metrics.days7" : range === 30 ? "metrics.days30" : "metrics.days90"),
  }));
  return (
    <>
      {updatedAt ? (
        <Text className="text-xs text-muted-foreground">
          {t("metrics.updated", { time: formatOverviewTime(updatedAt, locale) })}
        </Text>
      ) : null}
      <OptionChips
        label={t("metrics.period")}
        options={periodOptions}
        value={String(days)}
        onChange={(value) => onDaysChange(Number(value) as AdminRange)}
      />
      {currencyOptions.length > 0 ? (
        <OptionChips
          label={t("metrics.currency")}
          options={currencyOptions}
          value={currency}
          onChange={onCurrencyChange}
        />
      ) : null}
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        disabled={fetching}
        isLoading={fetching}
        onPress={onRefresh}
      >
        {t("metrics.refresh")}
      </Button>
    </>
  );
}
