"use client";

import type * as React from "react";
import { Share, Text, View } from "react-native";
import { Button } from "@/components/ui/button";

/** Link preview with native copy/share affordances for money requests. */
export function ShareLinkView({
  link,
  t,
  compact,
  copied,
  onCopy,
}: {
  link: string;
  t: (key: string) => string;
  compact?: boolean;
  copied: boolean;
  onCopy(): void;
}): React.JSX.Element {
  return (
    <View className="gap-2">
      <Text
        className="text-xs text-muted-foreground"
        numberOfLines={compact ? 1 : 2}
        ellipsizeMode="middle"
        selectable
        style={{ writingDirection: "ltr" }}
      >
        {link}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Button size="sm" variant="outline" accessibilityLabel={t("request.copy")} onPress={onCopy}>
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
