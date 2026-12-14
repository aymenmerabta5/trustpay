"use client";

import type * as React from "react";
import { Share, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/hooks/use-copy";

/** Link preview with native copy/share affordances for money requests. */
export function ShareLink({
  link,
  t,
  compact,
}: {
  link: string;
  t: (key: string) => string;
  compact?: boolean;
}): React.JSX.Element {
  const { copy, copied } = useCopy();
  return (
    <View className="gap-2">
      <Text
        className="text-xs text-muted-foreground"
        numberOfLines={compact ? 1 : 2}
        ellipsizeMode="middle"
        selectable
      >
        {link}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          accessibilityLabel={t("request.copy")}
          onPress={() => {
            void copy(link);
          }}
        >
          {copied ? t("request.copied") : t("request.copy")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          accessibilityLabel={t("request.share")}
          onPress={() => {
            void Share.share({ message: link }).catch(() => undefined);
          }}
        >
          {t("request.share")}
        </Button>
      </View>
    </View>
  );
}
