import type * as React from "react";
import { View } from "react-native";
import { Input, type InputProps } from "@/components/ui/input";
import { Text } from "@/components/ui/text";

interface MerchantFieldProps extends InputProps {
  label: string;
  hint?: string;
}

export function MerchantField({ label, hint, ...props }: MerchantFieldProps): React.JSX.Element {
  return (
    <View className="gap-1">
      <Text className="text-sm font-medium">{label}</Text>
      <Input accessibilityLabel={label} {...props} />
      {hint ? <Text className="text-xs text-muted-foreground">{hint}</Text> : null}
    </View>
  );
}
