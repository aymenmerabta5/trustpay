import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { AnalystQueueItem } from "../types";

export function AnalystCaseSignals({
  t,
  selected,
}: {
  t: AdminNativeTranslate;
  selected: AnalystQueueItem;
}): React.JSX.Element {
  return (
    <>
      {selected.explanations.length > 0 ? (
        <View className="gap-1.5">
          <Text className="text-xs font-medium uppercase text-muted-foreground">
            {t("analystQueue.explanations")}
          </Text>
          {selected.explanations.map((line, index) => (
            <View key={index} className="flex-row gap-2">
              <Text className="text-muted-foreground">•</Text>
              <Text className="flex-1 text-sm">{line}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {selected.reasonCodes.length > 0 ? (
        <View className="gap-1.5">
          <Text className="text-xs font-medium uppercase text-muted-foreground">
            {t("analystQueue.reasonCodes")}
          </Text>
          <View className="flex-row flex-wrap gap-1">
            {selected.reasonCodes.map((code) => (
              <Badge key={code} variant="outline">
                {code}
              </Badge>
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}
