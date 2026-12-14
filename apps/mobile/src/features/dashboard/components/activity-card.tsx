import type * as React from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { useTranslations } from "@/lib/i18n";
import { formatWalletAmount } from "@/features/wallet/model";
import {
  DASHBOARD_RANGES,
  formatChunkRange,
  rangeTranslationKey,
  type ActivityChunk,
  type DashboardRange,
} from "../model";
import type { DashboardActivity } from "../queries";
import type { DashboardTranslator } from "../use-dashboard-translations";

export function ActivityCard({
  activity,
  pending,
  error,
  currency,
  range,
  chunks,
  selectedChunk,
  locale,
  t,
  onRangeChange,
  onSelectChunk,
  onRetry,
}: {
  activity: DashboardActivity | undefined;
  pending: boolean;
  error: boolean;
  currency: string;
  range: DashboardRange;
  chunks: ActivityChunk[];
  selectedChunk: ActivityChunk | null;
  locale: string;
  t: DashboardTranslator;
  onRangeChange(range: DashboardRange): void;
  onSelectChunk(key: string): void;
  onRetry(): void;
}): React.JSX.Element {
  const commonT = useTranslations("common");
  const maxMinor = Math.max(
    ...chunks.map((chunk) => Math.max(chunk.inflowMinor, chunk.outflowMinor)),
    1,
  );
  // Each column holds an inflow and an outflow bar inside a 96pt strip.
  const barHeight = (value: number): number =>
    value === 0 ? 0 : Math.max(3, Math.round((value / maxMinor) * 36));

  return (
    <Card>
      <CardHeader className="gap-3">
        <CardTitle>{t("activity.title")}</CardTitle>
        <CardDescription>{t("activity.description")}</CardDescription>
        <View accessibilityRole="radiogroup" className="flex-row gap-2 pt-1">
          {DASHBOARD_RANGES.map((option) => (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ selected: range === option }}
              onPress={() => onRangeChange(option)}
              className={cn(
                "min-h-11 flex-1 items-center justify-center rounded-md border px-2",
                range === option ? "border-primary bg-primary" : "border-border bg-background",
              )}
            >
              <Text
                className={cn(
                  "text-xs font-medium",
                  range === option ? "text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {t(rangeTranslationKey(option))}
              </Text>
            </Pressable>
          ))}
        </View>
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
          <View className="gap-2">
            <View className="h-24 flex-row items-end gap-1">
              {chunks.map((chunk) => {
                const selected = selectedChunk?.key === chunk.key;
                const summary = t("activity.selectedSummary", {
                  inflow: formatWalletAmount(chunk.inflowMinor, currency, locale),
                  outflow: formatWalletAmount(chunk.outflowMinor, currency, locale),
                  entries: chunk.entries,
                });
                return (
                  <Pressable
                    key={chunk.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${formatChunkRange(chunk, locale)}. ${summary}`}
                    onPress={() => onSelectChunk(chunk.key)}
                    className={cn(
                      "h-full flex-1 items-center justify-end gap-0.5 rounded-sm",
                      selected && "bg-muted",
                    )}
                  >
                    <View
                      style={{ height: barHeight(chunk.inflowMinor) }}
                      className="w-full rounded-sm bg-success/80"
                    />
                    <View
                      style={{ height: barHeight(chunk.outflowMinor) }}
                      className="w-full rounded-sm bg-chart-3/70"
                    />
                  </Pressable>
                );
              })}
            </View>
            <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
              <View className="flex-row items-center gap-1.5">
                <View className="size-2 rounded-full bg-success" />
                <Text className="text-xs text-muted-foreground">{t("activity.inflow")}</Text>
              </View>
              <View className="flex-row items-center gap-1.5">
                <View className="size-2 rounded-full bg-chart-3" />
                <Text className="text-xs text-muted-foreground">{t("activity.outflow")}</Text>
              </View>
            </View>
            {selectedChunk ? (
              <View className="gap-1 rounded-md border border-border p-3">
                <Text className="text-sm font-medium">
                  {formatChunkRange(selectedChunk, locale)}
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {t("activity.selectedSummary", {
                    inflow: formatWalletAmount(selectedChunk.inflowMinor, currency, locale),
                    outflow: formatWalletAmount(selectedChunk.outflowMinor, currency, locale),
                    entries: selectedChunk.entries,
                  })}
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </CardContent>
    </Card>
  );
}
