import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";

/** Signed-in identity summary at the top of the navigation drawer. */
export function MenuIdentityCard({
  name,
  email,
  initials,
  fallbackName,
}: {
  name?: string | null;
  email?: string | null;
  initials: string;
  fallbackName: string;
}): React.JSX.Element {
  return (
    <View className="flex-row items-center gap-3 rounded-lg bg-muted px-3 py-3">
      <View className="size-10 items-center justify-center rounded-full bg-secondary">
        <Text className="text-xs font-bold">{initials}</Text>
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold" numberOfLines={1}>
          {name ?? fallbackName}
        </Text>
        {email ? (
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {email}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
