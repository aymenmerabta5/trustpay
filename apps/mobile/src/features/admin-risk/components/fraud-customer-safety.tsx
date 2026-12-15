import type * as React from "react";
import { View } from "react-native";
import { reasonCodeToSafetyMessage } from "@repo/services/risk-safety";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { safetyLocaleOf } from "../model";
import type { ScoredPayment } from "../types";

/** What the customer would read for each detector reason code. */
export function FraudCustomerSafety({
  t,
  locale,
  reasonCodes,
  params,
}: {
  t: AdminNativeTranslate;
  locale: string;
  reasonCodes: ScoredPayment["reasonCodes"];
  params: Record<string, string | number>;
}): React.JSX.Element {
  const safetyLocale = safetyLocaleOf(locale);
  return (
    <View className="gap-2">
      <Text className="text-xs font-medium text-muted-foreground">
        {t("scorer.customerMessage")}
      </Text>
      {reasonCodes.map((reason, index) => {
        const message = reasonCodeToSafetyMessage(reason.code, safetyLocale, params);
        return (
          <View
            key={`safety-${reason.code}-${index}`}
            className="gap-1 rounded-md border border-border p-2.5"
          >
            <Badge variant={message.severity === "danger" ? "destructive" : "secondary"}>
              {message.title}
            </Badge>
            <Text className="text-sm text-muted-foreground">{message.body}</Text>
          </View>
        );
      })}
    </View>
  );
}
