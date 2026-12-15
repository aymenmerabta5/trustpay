import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { costItemKey, formatDzdMajor } from "../model";
import type { ScoredPayment } from "../types";

const COST_ITEMS = ["approve", "review", "challenge", "hold", "block"] as const;

/** Expected cost of every detector action, with the chosen one highlighted. */
export function FraudCostBreakdown({
  t,
  locale,
  loss,
  action,
}: {
  t: AdminNativeTranslate;
  locale: string;
  loss: NonNullable<ScoredPayment["expectedLoss"]>;
  action: string;
}): React.JSX.Element {
  return (
    <View className="gap-2">
      <Text className="text-xs font-medium text-muted-foreground">
        {t("analystQueue.costTitle")}
      </Text>
      <View className="overflow-hidden rounded-md border border-border">
        {COST_ITEMS.map((item) => {
          const chosen = item === action;
          return (
            <View
              key={item}
              className={
                chosen
                  ? "flex-row items-center justify-between gap-3 bg-muted/60 px-2.5 py-1.5"
                  : "flex-row items-center justify-between gap-3 px-2.5 py-1.5"
              }
            >
              <Text className={chosen ? "text-sm font-medium" : "text-sm"}>
                {t(costItemKey(item))}
              </Text>
              <Text className="text-sm">{formatDzdMajor(loss.costs[item], locale)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
