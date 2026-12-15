import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { formatWalletAmount } from "@/features/wallet/model";
import type { ActivityChunk, DashboardRange } from "../model";
import type { DashboardActivity } from "../queries";
import type { DashboardTranslator } from "../use-dashboard-translations";
import { ActivityChart } from "./activity-chart";
import { ActivityControls } from "./activity-controls";

export function ActivityCard({
  activity,
  pending,
  error,
  currency,
  selectedCurrency,
  currencies,
  range,
  chunks,
  selectedChunk,
  locale,
  t,
  onRangeChange,
  onCurrencyChange,
  onSelectChunk,
  onRetry,
}: {
  activity: DashboardActivity | undefined;
  pending: boolean;
  error: boolean;
  currency: string;
  selectedCurrency: string;
  currencies: readonly string[];
  range: DashboardRange;
  chunks: ActivityChunk[];
  selectedChunk: ActivityChunk | null;
  locale: string;
  t: DashboardTranslator;
  onRangeChange(range: DashboardRange): void;
  onCurrencyChange(currency: string): void;
  onSelectChunk(key: string): void;
  onRetry(): void;
}): React.JSX.Element {
  const commonT = useTranslations("common");

  return (
    <Card>
      <CardHeader className="gap-3">
        <CardTitle>{t("activity.title")}</CardTitle>
        <CardDescription>{t("activity.description")}</CardDescription>
        <ActivityControls
          range={range}
          currencies={currencies}
          selectedCurrency={selectedCurrency}
          onRangeChange={onRangeChange}
          onCurrencyChange={onCurrencyChange}
          t={t}
        />
      </CardHeader>
      <CardContent className="gap-3">
        {activity ? (
          <View className="flex-row flex-wrap gap-2">
            <View className="min-w-28 flex-1 gap-0.5 rounded-md bg-muted px-3 py-2">
              <Text className="text-xs text-muted-foreground">{t("activity.totalIn")}</Text>
              <Text className="text-sm font-semibold text-success">
                {formatWalletAmount(activity.totalInflowMinor, currency, locale)}
              </Text>
            </View>
            <View className="min-w-28 flex-1 gap-0.5 rounded-md bg-muted px-3 py-2">
              <Text className="text-xs text-muted-foreground">{t("activity.totalOut")}</Text>
              <Text className="text-sm font-semibold">
                {formatWalletAmount(activity.totalOutflowMinor, currency, locale)}
              </Text>
            </View>
            <Text className="self-center text-xs text-muted-foreground">
              {t("activity.entries", { count: activity.entryCount })}
            </Text>
          </View>
        ) : null}

        {pending ? (
          <Skeleton className="h-28 w-full rounded-lg" />
        ) : error && !activity ? (
          <View className="items-start gap-2 py-4">
            <Text className="text-sm text-muted-foreground">{t("activity.unavailable")}</Text>
            <Button variant="outline" size="sm" onPress={onRetry}>
              <Text>{commonT("retry")}</Text>
            </Button>
          </View>
        ) : !activity ? (
          <Text className="py-6 text-center text-sm text-muted-foreground">
            {t("activity.unavailable")}
          </Text>
        ) : activity.entryCount === 0 ? (
          <View className="items-center justify-center gap-2 rounded-lg border border-dashed border-border py-8">
            <Text className="text-sm text-muted-foreground">{t("activity.empty")}</Text>
          </View>
        ) : (
          <ActivityChart
            chunks={chunks}
            selectedChunk={selectedChunk}
            currency={currency}
            locale={locale}
            t={t}
            onSelectChunk={onSelectChunk}
          />
        )}
      </CardContent>
    </Card>
  );
}
