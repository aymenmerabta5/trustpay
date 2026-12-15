import type * as React from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import type { AdminNativeKey, AdminNativeTranslate } from "@/features/admin-users/messages";
import { cn } from "@/lib/utils";
import type { AnalystQueueFilters } from "../types";

const FILTERS: readonly {
  key: string;
  value: AnalystQueueFilters;
  label: AdminNativeKey;
}[] = [
  { key: "all", value: {}, label: "queue.filterAll" },
  { key: "pending", value: { status: "pending" }, label: "queue.status.pending" },
  { key: "in_review", value: { status: "in_review" }, label: "queue.status.in_review" },
  { key: "decided", value: { status: "decided" }, label: "queue.filterDecided" },
  { key: "escalated", value: { status: "escalated" }, label: "queue.filterEscalated" },
  { key: "simulated", value: { source: "simulated" }, label: "queue.filterSimulated" },
];

function sameFilter(left: AnalystQueueFilters, right: AnalystQueueFilters): boolean {
  return (
    (left.status ?? null) === (right.status ?? null) &&
    (left.disposition ?? null) === (right.disposition ?? null) &&
    (left.source ?? null) === (right.source ?? null)
  );
}

/** Status/source filter chips for the analyst queue. */
export function QueueFilters({
  filters,
  t,
  onChange,
}: {
  filters: AnalystQueueFilters;
  t: AdminNativeTranslate;
  onChange: (filters: AnalystQueueFilters) => void;
}): React.JSX.Element {
  return (
    <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
      {FILTERS.map((filter) => {
        const active = sameFilter(filters, filter.value);
        return (
          <Pressable
            key={filter.key}
            accessibilityRole="radio"
            accessibilityLabel={t(filter.label)}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(filter.value)}
            className={cn(
              "min-h-11 items-center justify-center rounded-md border px-3 py-2",
              active ? "border-primary bg-primary" : "border-input bg-background",
            )}
          >
            <Text
              className={cn(
                "text-xs font-medium",
                active ? "text-primary-foreground" : "text-foreground",
              )}
            >
              {t(filter.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
