import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";

/** Chat-bubble glyph drawn with views so no icon dependency is required. */
function GuideGlyph(): React.JSX.Element {
  return (
    <View
      accessible={false}
      className="h-4 w-4 items-center justify-center rounded-md border border-foreground"
    >
      <View className="flex-row gap-0.5">
        <View className="size-0.5 rounded-full bg-foreground" />
        <View className="size-0.5 rounded-full bg-foreground" />
        <View className="size-0.5 rounded-full bg-foreground" />
      </View>
      <View className="absolute -bottom-1 end-1 h-1 w-1 rotate-45 border-b border-e border-foreground bg-background" />
    </View>
  );
}

/** Persistent TrustPay Guide entry point (web keeps a floating launcher). */
export function GuideButton({
  accessibilityLabel,
}: {
  accessibilityLabel: string;
}): React.JSX.Element {
  return (
    <Link href="/agent" asChild>
      <Button variant="ghost" size="icon" accessibilityLabel={accessibilityLabel}>
        <GuideGlyph />
      </Button>
    </Link>
  );
}
