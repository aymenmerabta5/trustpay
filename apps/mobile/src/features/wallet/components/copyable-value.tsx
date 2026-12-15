"use client";
import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

interface CopyableValueProps {
  label: string;
  value: string;
  copyLabel: string;
  copiedLabel: string;
  copied: boolean;
  copyAccessibilityLabel: string;
  onCopy?(): void;
  mono?: boolean;
  numberOfLines?: number;
}

/** Read-only identifier with an optional copy action and confirmation label. */
export function CopyableValue({
  label,
  value,
  copyLabel,
  copiedLabel,
  copied,
  copyAccessibilityLabel,
  onCopy,
  mono = false,
  numberOfLines = 1,
}: CopyableValueProps): React.JSX.Element {
  return (
    <View className="gap-1">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <View className="flex-row items-center gap-2">
        <Text
          className={mono ? "min-w-0 flex-1 font-mono text-sm" : "min-w-0 flex-1 text-sm"}
          selectable
          numberOfLines={numberOfLines}
          style={{ writingDirection: "ltr" }}
        >
          {value}
        </Text>
        {onCopy ? (
          <Button
            size="sm"
            variant="outline"
            accessibilityLabel={copyAccessibilityLabel}
            onPress={onCopy}
          >
            {copied ? copiedLabel : copyLabel}
          </Button>
        ) : null}
      </View>
    </View>
  );
}
