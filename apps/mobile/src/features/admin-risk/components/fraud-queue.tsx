import type * as React from "react";
import { Pressable, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { decisionKey, eventAmount, formatEventTime, formatRiskAmount } from "../model";
import type { RiskEvent } from "../types";
import type { FraudQueueModel } from "../use-fraud-queue";
import { EmptyState, LoadError, LoadingBlock } from "@/features/admin-users/components/admin-ui";

export function FraudQueue({
  model,
}: {
  model: Pick<
    FraudQueueModel,
    "items" | "selected" | "isLoading" | "loadErrorText" | "retry" | "selectEvent" | "t" | "locale"
  >;
}): React.JSX.Element {
  const { t, locale } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fraud.queueTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        {model.loadErrorText ? (
          <LoadError
            title={t("fraud.errorTitle")}
            message={model.loadErrorText}
            retryLabel={t("common.retry")}
            onRetry={model.retry}
          />
        ) : null}
        {model.isLoading ? <LoadingBlock label={t("common.loading")} /> : null}
        {!model.isLoading && !model.loadErrorText && model.items.length === 0 ? (
          <EmptyState title={t("fraud.empty")} />
        ) : null}
        {model.items.length > 0 ? (
          <View className="gap-2">
            {model.items.map((item) => (
              <FraudRow
                key={item.id}
                item={item}
                locale={locale}
                label={t}
                selected={item.id === model.selected?.id}
                onPress={() => model.selectEvent(item.id)}
              />
            ))}
          </View>
        ) : null}
      </CardContent>
    </Card>
  );
}

function FraudRow({
  item,
  locale,
  label,
  selected,
  onPress,
}: {
  item: RiskEvent;
  locale: string;
  label: FraudQueueModel["t"];
  selected: boolean;
  onPress: () => void;
}): React.JSX.Element {
  const amount = eventAmount(item);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={
        selected
          ? "gap-1.5 rounded-lg border border-primary bg-muted p-3"
          : "gap-1.5 rounded-lg border border-border p-3"
      }
    >
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge
          variant={
            item.decision === "block"
              ? "destructive"
              : item.decision === "hold"
                ? "secondary"
                : "outline"
          }
        >
          {label(decisionKey(item.decision))}
        </Badge>
        <Text className="text-sm font-medium">
          {label("fraud.score")}: {item.score}
        </Text>
        {amount ? (
          <Text className="text-sm">{formatRiskAmount(amount, locale)}</Text>
        ) : (
          <Text className="text-sm text-muted-foreground">
            {item.subjectType}
            {item.subjectId ? `: ${item.subjectId}` : ""}
          </Text>
        )}
      </View>
      <Text className="text-sm text-muted-foreground">{item.reason ?? "—"}</Text>
      <Text className="text-xs text-muted-foreground">
        {formatEventTime(item.createdAt, locale)}
      </Text>
    </Pressable>
  );
}
