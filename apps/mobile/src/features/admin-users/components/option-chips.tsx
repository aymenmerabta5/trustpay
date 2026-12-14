import type * as React from "react";
import { Pressable, View } from "react-native";
import { Label } from "@/components/ui/label";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

interface Option<Value extends string> {
  value: Value;
  label: string;
}

export function OptionChips<Value extends string>({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: readonly Option<Value>[];
  value: Value;
  disabled?: boolean;
  onChange: (value: Value) => void;
}): React.JSX.Element {
  return (
    <View className="gap-1.5">
      <Label>{label}</Label>
      <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected, disabled: Boolean(disabled) }}
              disabled={disabled}
              onPress={() => onChange(option.value)}
              className={cn(
                "min-h-11 items-center justify-center rounded-md border px-3 py-2",
                selected ? "border-primary bg-primary" : "border-input bg-background",
                disabled && "opacity-50",
              )}
            >
              <Text
                className={cn(
                  "text-sm font-medium",
                  selected ? "text-primary-foreground" : "text-foreground",
                )}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
