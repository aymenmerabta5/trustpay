import type * as React from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import type { NamespaceTranslate } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AGENT_STARTERS } from "../model";

/** Suggested questions that send a ready-made prompt to the guide. */
export function AgentStarters({
  busy,
  onSelectPrompt,
  t,
}: {
  busy: boolean;
  onSelectPrompt(prompt: string): void;
  t: NamespaceTranslate<"agent">;
}): React.JSX.Element {
  return (
    <View className="gap-2">
      <Text className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t("startersLabel")}
      </Text>
      {AGENT_STARTERS.map((id, index) => (
        <Pressable
          key={id}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => onSelectPrompt(t(`starters.${id}.prompt`))}
          className={cn(
            "min-h-11 flex-row items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-3 active:bg-muted",
            busy && "opacity-50",
          )}
        >
          <View className="size-8 items-center justify-center rounded-lg bg-brand-soft">
            <Text className="text-sm font-semibold text-brand">{index + 1}</Text>
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="text-sm font-medium">{t(`starters.${id}.title`)}</Text>
            <Text className="text-xs text-muted-foreground">{t(`starters.${id}.description`)}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
