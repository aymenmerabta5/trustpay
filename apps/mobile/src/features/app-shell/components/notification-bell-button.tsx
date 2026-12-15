import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

/** Bell glyph drawn with views so no icon dependency is required. */
function BellGlyph(): React.JSX.Element {
  return (
    <View accessible={false} className="items-center">
      <View className="h-4 w-4 rounded-t-full rounded-b-sm border border-foreground" />
      <View className="h-0.5 w-1.5 rounded-full bg-foreground" />
    </View>
  );
}

export function NotificationBellButton({
  unreadCount,
  onPress,
  accessibilityLabel,
}: {
  unreadCount: number;
  onPress: () => void;
  accessibilityLabel: string;
}): React.JSX.Element {
  const badge = unreadCount > 9 ? "9+" : String(unreadCount);
  return (
    <Button
      variant="ghost"
      size="icon"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={unreadCount > 0 ? { text: badge } : undefined}
      onPress={onPress}
    >
      <BellGlyph />
      {unreadCount > 0 ? (
        <View
          accessible={false}
          className="absolute -end-1 -top-1 h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1"
        >
          <Text className="text-[10px] font-bold text-primary-foreground">{badge}</Text>
        </View>
      ) : null}
    </Button>
  );
}
