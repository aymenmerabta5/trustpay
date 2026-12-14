import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import { formatMarketingAmount } from "../model";
import type { MarketingTranslator } from "../use-marketing-translations";
import { AmountText } from "./amount-text";

function VisualFrame({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <View className="gap-3 rounded-lg border border-border bg-background/70 p-4">{children}</View>
  );
}

function Initial({ letter }: { letter: string }): React.JSX.Element {
  return (
    <View
      aria-hidden
      className="size-8 shrink-0 items-center justify-center rounded-full bg-secondary"
    >
      <Text className="text-xs font-medium">{letter}</Text>
    </View>
  );
}

function AmountRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <AmountText className="text-xs font-medium">{value}</AmountText>
    </View>
  );
}

export function WalletLedgerVisual({
  t,
  locale,
}: {
  t: MarketingTranslator;
  locale: string;
}): React.JSX.Element {
  return (
    <VisualFrame>
      <AmountRow
        label={t("features.debits")}
        value={formatMarketingAmount(512.35, "USD", locale)}
      />
      <AmountRow
        label={t("features.credits")}
        value={formatMarketingAmount(512.35, "USD", locale)}
      />
      <View className="flex-row items-center justify-between gap-3 border-t border-border pt-2.5">
        <Text className="text-xs text-muted-foreground">{t("features.difference")}</Text>
        <View className="flex-row items-center gap-1.5">
          <AmountText className="text-xs font-medium text-success">
            {formatMarketingAmount(0, "USD", locale)}
          </AmountText>
          <Text aria-hidden className="text-xs text-brand">
            ✓
          </Text>
          <Text className="text-xs text-brand">{t("features.balanced")}</Text>
        </View>
      </View>
    </VisualFrame>
  );
}

export function SendVisual({ locale }: { locale: string }): React.JSX.Element {
  return (
    <VisualFrame>
      <View className="flex-row items-center gap-2">
        <Initial letter="A" />
        <View aria-hidden className="min-w-0 flex-1 border-t border-dashed border-border" />
        <Badge className="border-brand/20 bg-brand-soft" textClassName="text-brand">
          <AmountText className="text-brand">{formatMarketingAmount(25, "USD", locale)}</AmountText>
        </Badge>
        <View aria-hidden className="min-w-0 flex-1 border-t border-dashed border-border" />
        <Initial letter="B" />
      </View>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-[11px] text-muted-foreground">alice@trustpay.test</Text>
        <Text className="text-[11px] text-muted-foreground">@bob</Text>
      </View>
    </VisualFrame>
  );
}

export function LinkVisual({
  t,
  locale,
}: {
  t: MarketingTranslator;
  locale: string;
}): React.JSX.Element {
  return (
    <VisualFrame>
      <View className="flex-row items-center gap-2">
        <View aria-hidden className="size-1.5 rounded-full bg-brand" />
        <Text
          className="min-w-0 flex-1 font-mono text-[11px] text-muted-foreground"
          numberOfLines={1}
        >
          trustpay.app/pay/tp_7f3a
        </Text>
      </View>
      <View className="flex-row items-end justify-between gap-3">
        <AmountText className="text-lg font-semibold">
          {formatMarketingAmount(64, "USD", locale)}
        </AmountText>
        <Badge className="border-brand/20 bg-brand-soft" textClassName="text-brand">
          {`✓ ${t("features.paid")}`}
        </Badge>
      </View>
    </VisualFrame>
  );
}

export function MerchantVisual({
  t,
  locale,
}: {
  t: MarketingTranslator;
  locale: string;
}): React.JSX.Element {
  return (
    <VisualFrame>
      <View className="flex-row items-center justify-between gap-3">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <View aria-hidden className="size-1.5 rounded-full bg-brand" />
          <Text className="text-xs font-medium" numberOfLines={1}>
            Meridian Store
          </Text>
        </View>
        <AmountText className="shrink-0 text-xs">
          {formatMarketingAmount(64, "USD", locale)}
        </AmountText>
      </View>
      <View className="flex-row items-center justify-between gap-3 border-t border-border pt-2.5">
        <Text className="text-xs text-muted-foreground">{t("features.payout")}</Text>
        <AmountText className="text-xs font-medium text-success">
          {`+ ${formatMarketingAmount(62.4, "USD", locale)}`}
        </AmountText>
      </View>
    </VisualFrame>
  );
}

export function DisputesVisual({ t }: { t: MarketingTranslator }): React.JSX.Element {
  const rows = [
    { label: t("features.caseReview"), tone: "text-warning", glyph: "!" },
    { label: t("features.riskTriggered"), tone: "text-destructive", glyph: "!" },
    { label: t("features.refundIssued"), tone: "text-brand", glyph: "✓" },
  ];
  return (
    <VisualFrame>
      {rows.map((row) => (
        <View key={row.label} className="flex-row items-center gap-2.5">
          <View
            aria-hidden
            className="size-6 shrink-0 items-center justify-center rounded-full bg-muted"
          >
            <Text className={`text-[11px] font-semibold ${row.tone}`}>{row.glyph}</Text>
          </View>
          <Text className="min-w-0 flex-1 text-xs" numberOfLines={1}>
            {row.label}
          </Text>
        </View>
      ))}
    </VisualFrame>
  );
}
