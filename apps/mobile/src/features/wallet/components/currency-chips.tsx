"use client";
import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { SIMULATED_CURRENCIES } from "../model";
import type { WalletTranslator } from "../use-wallet-translations";

/** Selectable simulated-currency chips shared by the wallet sheets. */
export function CurrencyChips({
  t,
  value,
  onChange,
  disabled = false,
}: {
  t: WalletTranslator;
  value: string;
  onChange(currency: string): void;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <View className="flex-row flex-wrap gap-2">
      {SIMULATED_CURRENCIES.map((option) => (
        <Button
          key={option}
          size="sm"
          variant={option === value ? "default" : "outline"}
          accessibilityLabel={`${t("money.currencyLabel")} ${option}`}
          accessibilityState={{ selected: option === value, disabled }}
          disabled={disabled}
          onPress={() => onChange(option)}
        >
          {option}
        </Button>
      ))}
    </View>
  );
}
