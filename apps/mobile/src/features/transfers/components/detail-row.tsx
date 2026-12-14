"use client";

import type * as React from "react";
import { Text, View } from "react-native";

/**
 * Stacked label/value pair for receipts and request details. Stacking keeps
 * long identifiers readable and behaves identically in LTR and RTL layouts.
 */
export function DetailRow({
  label,
  value,
  selectable,
}: {
  label: string;
  value: string;
  selectable?: boolean;
}): React.JSX.Element {
  return (
    <View className="gap-0.5">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text className="text-sm" selectable={selectable}>
        {value}
      </Text>
    </View>
  );
}
