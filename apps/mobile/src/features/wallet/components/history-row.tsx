"use client";
import type * as React from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { formatWalletAmount, formatWalletDate, historyKindLabelKey } from "../model";
import type { HistoryEntry } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

export function HistoryRow({
  entry,
  t,
  locale,
  onPress,
  className,
}: {
  entry: HistoryEntry;
  t: WalletTranslator;
  locale: string;
  onPress(transactionId: string): void;
  className?: string;
}): React.JSX.Element {
  const kind = t(historyKindLabelKey(entry.kind));
  const date = formatWalletDate(entry.createdAt, locale);
  const amount = `${entry.amountMinor >= 0 ? "+" : ""}${formatWalletAmount(
    entry.amountMinor,
    entry.currency,
    locale,
  )}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${kind}, ${date}, ${amount}`}
      onPress={() => onPress(entry.transactionId)}
      className={cn("min-h-11 flex-row items-center justify-between gap-3 py-3", className)}
    >
      <View className="min-w-0 flex-1 flex-col">
        <Text className="font-medium" numberOfLines={1}>
          {kind}
        </Text>
        <Text className="text-sm text-muted-foreground">{date}</Text>
      </View>
      <Text className="font-medium" style={{ writingDirection: "ltr" }}>
        {amount}
      </Text>
    </Pressable>
  );
}
