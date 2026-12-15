"use client";
import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import { formatWalletAmount } from "../model";
import type { TransactionDetail } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

/** Ledger entries of a transaction, one compact block per entry. */
export function TransactionEntries({
  entries,
  t,
  locale,
}: {
  entries: TransactionDetail["entries"];
  t: WalletTranslator;
  locale: string;
}): React.JSX.Element {
  return (
    <View className="gap-3">
      <Text className="pt-2 font-semibold">{t("detail.entries")}</Text>
      {entries.map((entry, index) => (
        <View
          key={entry.id}
          className={index < entries.length - 1 ? "gap-2 border-b border-border pb-3" : "gap-2"}
        >
          <View className="flex-row items-center justify-between gap-2">
            <View className="min-w-0 flex-1 flex-row items-center gap-2">
              <Text numberOfLines={1}>{entry.entryKind}</Text>
              {entry.isOwn ? <Badge variant="outline">{t("detail.yours")}</Badge> : null}
            </View>
            <Text className="font-medium" style={{ writingDirection: "ltr" }}>
              {formatWalletAmount(entry.amountMinor, entry.currency, locale)}
            </Text>
          </View>
          <View className="flex-row items-center justify-between gap-2">
            <Text
              className="min-w-0 flex-1 text-xs text-muted-foreground"
              ellipsizeMode="middle"
              numberOfLines={1}
              selectable
              style={{ writingDirection: "ltr" }}
            >
              {entry.walletId}
            </Text>
            <Text className="text-xs text-muted-foreground" style={{ writingDirection: "ltr" }}>
              {t("detail.balanceAfter")}:{" "}
              {formatWalletAmount(entry.balanceAfterMinor, entry.currency, locale)}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}
