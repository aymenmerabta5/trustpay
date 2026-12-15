import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import {
  formatMarketingAmount,
  previewBalances,
  walletActivity,
  walletQuickActions,
} from "../model";
import type { MarketingTranslator } from "../use-marketing-translations";
import { AmountText } from "./amount-text";

/** Static, clearly labelled preview of the wallet surface (never real balances). */
export function WalletPreviewCard({
  t,
  locale,
}: {
  t: MarketingTranslator;
  locale: string;
}): React.JSX.Element {
  return (
    <View className="overflow-hidden rounded-2xl border border-border bg-card shadow-popover">
      <View className="flex-row items-center justify-between gap-3 border-b border-border px-4 py-3">
        <Text className="min-w-0 flex-1 text-sm font-medium" numberOfLines={1}>
          {t("walletPreview.title")}
        </Text>
        <Badge className="border-brand/20 bg-brand-soft" textClassName="text-brand">
          {t("walletPreview.simulated")}
        </Badge>
      </View>

      <View className="gap-4 p-4">
        <View className="gap-1">
          <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <Text className="text-xs text-muted-foreground">{t("walletPreview.available")}</Text>
            <Text className="text-xs font-medium text-brand">
              {"+ "}
              <AmountText>{formatMarketingAmount(212.4, "USD", locale)}</AmountText>
              {` ${t("walletPreview.thisMonth")}`}
            </Text>
          </View>
          <AmountText
            accessibilityLabel={`${t("walletPreview.available")}: ${formatMarketingAmount(
              previewBalances[0].value,
              "USD",
              locale,
            )}`}
            className="text-3xl font-semibold tracking-tight"
          >
            {formatMarketingAmount(previewBalances[0].value, "USD", locale)}
          </AmountText>
        </View>

        <View className="flex-row gap-2">
          {previewBalances.map((balance) => (
            <View
              key={balance.currency}
              className="min-w-0 flex-1 rounded-lg border border-border bg-background/70 px-2.5 py-2"
            >
              <Text className="text-[11px] text-muted-foreground">{balance.currency}</Text>
              <AmountText className="mt-0.5 text-xs font-medium" numberOfLines={1}>
                {formatMarketingAmount(balance.value, balance.currency, locale)}
              </AmountText>
            </View>
          ))}
        </View>

        <View className="flex-row gap-2">
          {walletQuickActions.map((action) => (
            <View
              key={action}
              className="flex-1 items-center gap-1.5 rounded-lg border border-border bg-background/70 px-2 py-2.5"
            >
              <View aria-hidden className="size-1.5 rounded-full bg-brand" />
              <Text className="text-xs font-medium" numberOfLines={1}>
                {t(`walletPreview.${action}`)}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View className="border-t border-border bg-muted/30 px-4 pb-1 pt-3">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="text-xs font-medium">{t("walletPreview.activity")}</Text>
          <Text className="text-[11px] text-muted-foreground">{t("walletPreview.thisMonth")}</Text>
        </View>
        <View>
          {walletActivity.map((row, index) => {
            const incoming = row.direction === "in";
            return (
              <View
                key={row.id}
                className={cn(
                  "flex-row items-center gap-3 py-2.5",
                  index < walletActivity.length - 1 && "border-b border-border/60",
                )}
              >
                <View
                  aria-hidden
                  className="size-7 items-center justify-center rounded-full border border-border bg-background"
                >
                  <Text className="text-xs text-muted-foreground">{incoming ? "+" : "−"}</Text>
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-xs font-medium" numberOfLines={1}>
                    {t(`walletPreview.${row.id}`)}
                  </Text>
                  <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                    {row.name}
                    {" · "}
                    <Text className={row.status === "pending" ? "text-warning" : undefined}>
                      {t(`walletPreview.${row.status}`)}
                    </Text>
                  </Text>
                </View>
                <AmountText
                  className={cn(
                    "shrink-0 text-xs font-medium",
                    incoming ? "text-success" : "text-foreground",
                  )}
                >
                  {`${incoming ? "+" : "−"}${formatMarketingAmount(row.value, "USD", locale)}`}
                </AmountText>
              </View>
            );
          })}
        </View>
      </View>

      <View className="flex-row items-center gap-2.5 border-t border-border px-4 py-3">
        <View aria-hidden className="size-6 items-center justify-center rounded-full bg-brand-soft">
          <Text className="text-[11px] font-semibold text-brand">✓</Text>
        </View>
        <Text className="min-w-0 flex-1 text-[11px] text-muted-foreground" numberOfLines={1}>
          {t("walletPreview.linkPaid")}
        </Text>
        <AmountText className="shrink-0 text-xs font-semibold">
          {`+ ${formatMarketingAmount(64, "USD", locale)}`}
        </AmountText>
      </View>
    </View>
  );
}
