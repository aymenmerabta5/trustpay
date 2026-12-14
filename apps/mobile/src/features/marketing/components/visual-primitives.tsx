import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { AmountText } from "./amount-text";

export function VisualFrame({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <View className="gap-3 rounded-lg border border-border bg-background/70 p-4">{children}</View>
  );
}

export function Initial({ letter }: { letter: string }): React.JSX.Element {
  return (
    <View
      aria-hidden
      className="size-8 shrink-0 items-center justify-center rounded-full bg-secondary"
    >
      <Text className="text-xs font-medium">{letter}</Text>
    </View>
  );
}

export function AmountRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <AmountText className="text-xs font-medium">{value}</AmountText>
    </View>
  );
}
