import type * as React from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { ANALYST_STATUS_FILTERS, queueStatusKey } from "../analyst-model";
import type { AnalystQueueStatus } from "../types";

export function AnalystStatusFilter({
  t,
  status,
  onStatusChange,
}: {
  t: AdminNativeTranslate;
  status: AnalystQueueStatus | null;
  onStatusChange: (status: AnalystQueueStatus | null) => void;
}): React.JSX.Element {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("analystQueue.queueTitle")}
      className="flex-row flex-wrap gap-1.5"
    >
      {ANALYST_STATUS_FILTERS.map((value) => {
        const active = value === status;
        const label = value === null ? t("analystQueue.filterAll") : t(queueStatusKey(value));
        return (
          <Pressable
            key={value ?? "all"}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={label}
            onPress={() => onStatusChange(value)}
            className={
              active
                ? "min-h-11 items-center justify-center rounded-full border border-primary bg-primary px-3"
                : "min-h-11 items-center justify-center rounded-full border border-border px-3"
            }
          >
            <Text
              className={
                active ? "text-xs font-semibold text-primary-foreground" : "text-xs font-medium"
              }
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
