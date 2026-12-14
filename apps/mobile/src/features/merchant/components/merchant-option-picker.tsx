import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

export interface MerchantOption {
  label: string;
  value: string;
}

interface MerchantOptionPickerProps {
  label: string;
  options: readonly MerchantOption[];
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
}

export function MerchantOptionPicker({
  label,
  options,
  value,
  onChange,
  disabled,
}: MerchantOptionPickerProps): React.JSX.Element {
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium">{label}</Text>
      <View className="flex-row flex-wrap gap-2" accessibilityLabel={label}>
        {options.map((option) => (
          <Button
            key={option.value}
            size="sm"
            variant={option.value === value ? "default" : "outline"}
            accessibilityState={{ selected: option.value === value }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
          >
            <Text>{option.label}</Text>
          </Button>
        ))}
      </View>
    </View>
  );
}
