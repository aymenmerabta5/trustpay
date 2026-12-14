"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";

export interface CurrencyOption {
  value: string;
  label: string;
}

/** Segmented currency picker: the native counterpart of the web `<select>`. */
export function CurrencyChips({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: readonly CurrencyOption[];
  onChange(value: string): void;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Button
              key={option.value}
              size="sm"
              variant={selected ? "default" : "outline"}
              disabled={disabled}
              accessibilityLabel={`${label}: ${option.label}`}
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
            >
              {option.label}
            </Button>
          );
        })}
      </View>
    </View>
  );
}
