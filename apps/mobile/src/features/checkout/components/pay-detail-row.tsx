import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";

export function PayDetailRow({
  label,
  value,
}: {
  label: string;
  value: string;
}): React.JSX.Element {
  return (
    <View className="flex-row items-start justify-between gap-3">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <Text className="flex-1 text-end text-sm" selectable>
        {value}
      </Text>
    </View>
  );
}
