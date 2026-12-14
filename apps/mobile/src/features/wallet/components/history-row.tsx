"use client";
import type * as React from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { formatWalletAmount, formatWalletDate } from "../model";
import type { HistoryEntry } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

export function HistoryRow({
  entry,
  t,
  locale,
  onPress,
}: {
  entry: HistoryEntry;
  t: WalletTranslator;
  locale: string;
  onPress(transactionId: string): void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onPress(entry.transactionId)}
      className="min-h-11 flex-row items-center justify-between gap-2 border-b border-border py-3"
    >
      <View className="min-w-0 flex-col">
        <Text className="font-medium">{t(`kinds.${entry.kind}`)}</Text>
        <Text className="text-sm text-muted-foreground">
          {formatWalletDate(entry.createdAt, locale)}
        </Text>
      </View>
      <Text className="font-medium">
        {entry.amountMinor >= 0 ? "+" : ""}
        {formatWalletAmount(entry.amountMinor, entry.currency, locale)}
      </Text>
    </Pressable>
  );
}
