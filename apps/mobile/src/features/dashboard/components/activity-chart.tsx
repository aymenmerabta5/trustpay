import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { formatWalletAmount } from "@/features/wallet/model";
import { formatChunkRange, type ActivityChunk } from "../model";
import type { DashboardTranslator } from "../use-dashboard-translations";

export function ActivityChart({
  chunks,
  selectedChunk,
  currency,
  locale,
  t,
  onSelectChunk,
}: {
  chunks: ActivityChunk[];
  selectedChunk: ActivityChunk | null;
  currency: string;
  locale: string;
  t: DashboardTranslator;
  onSelectChunk(key: string): void;
}): React.JSX.Element {
  const maxMinor = Math.max(
    ...chunks.map((chunk) => Math.max(chunk.inflowMinor, chunk.outflowMinor)),
    1,
  );
  // Each column holds an inflow and an outflow bar inside a 96pt strip.
  const barHeight = (value: number): number =>
    value === 0 ? 0 : Math.max(3, Math.round((value / maxMinor) * 36));

  return (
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
          <Text className="text-sm font-medium">{formatChunkRange(selectedChunk, locale)}</Text>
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
  );
}
