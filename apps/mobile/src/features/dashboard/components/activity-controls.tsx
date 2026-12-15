import type * as React from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { DASHBOARD_RANGES, rangeTranslationKey, type DashboardRange } from "../model";
import type { DashboardTranslator } from "../use-dashboard-translations";

/** Range and currency pickers for the dashboard activity chart. */
export function ActivityControls({
  range,
  currencies,
  selectedCurrency,
  onRangeChange,
  onCurrencyChange,
  t,
}: {
  range: DashboardRange;
  currencies: readonly string[];
  selectedCurrency: string;
  onRangeChange(range: DashboardRange): void;
  onCurrencyChange(currency: string): void;
  t: DashboardTranslator;
}): React.JSX.Element {
  return (
    <>
      {currencies.length > 1 ? (
        <View
          accessibilityLabel={t("activity.currency")}
          accessibilityRole="radiogroup"
          className="flex-row flex-wrap gap-2 pt-1"
        >
          {currencies.map((code) => (
            <Pressable
              key={code}
              accessibilityRole="radio"
              accessibilityState={{ selected: selectedCurrency === code }}
              onPress={() => onCurrencyChange(code)}
              className={cn(
                "min-h-11 min-w-11 items-center justify-center rounded-md border px-3",
                selectedCurrency === code
                  ? "border-primary bg-primary"
                  : "border-border bg-background",
              )}
            >
              <Text
                className={cn(
                  "text-xs font-medium",
                  selectedCurrency === code ? "text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {code}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View accessibilityRole="radiogroup" className="flex-row gap-2 pt-1">
        {DASHBOARD_RANGES.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ selected: range === option }}
            onPress={() => onRangeChange(option)}
            className={cn(
              "min-h-11 flex-1 items-center justify-center rounded-md border px-2",
              range === option ? "border-primary bg-primary" : "border-border bg-background",
            )}
          >
            <Text
              className={cn(
                "text-xs font-medium",
                range === option ? "text-primary-foreground" : "text-muted-foreground",
              )}
            >
              {t(rangeTranslationKey(option))}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}
