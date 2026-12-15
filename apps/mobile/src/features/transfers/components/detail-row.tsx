"use client";

import type * as React from "react";
import { Text, View } from "react-native";

/**
 * Stacked label/value pair for receipts and request details. Stacking keeps
 * long identifiers readable and behaves identically in LTR and RTL layouts.
 *
 * `ltr` pins machine values (amounts, references, dates) to logical LTR order:
 * `writingDirection` covers iOS text and Unicode isolates keep mixed
 * number/currency runs from reordering in RTL. Selectable values skip the
 * isolates so copied references stay clean.
 */
export function DetailRow({
  label,
  value,
  selectable,
  ltr,
}: {
  label: string;
  value: string;
  selectable?: boolean;
  ltr?: boolean;
}): React.JSX.Element {
  return (
    <View className="gap-0.5">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text
        className="text-sm"
        selectable={selectable}
        style={ltr ? { writingDirection: "ltr" } : undefined}
      >
        {ltr && !selectable ? `\u2066${value}\u2069` : value}
      </Text>
    </View>
  );
}
