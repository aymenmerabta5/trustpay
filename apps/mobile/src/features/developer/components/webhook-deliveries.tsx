import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { DeveloperWorkspaceModel } from "../use-developer-workspace";

export function WebhookDeliveries({
  model,
}: {
  model: DeveloperWorkspaceModel;
}): React.JSX.Element {
  const { t, pending, webhooks } = model;
  if (!webhooks.selectedEndpointId) {
    return <Text className="text-xs text-muted-foreground">{t("webhooks.deliveriesHint")}</Text>;
  }
  return (
    <View className="gap-2">
      <Text className="text-sm font-semibold">{t("webhooks.deliveriesTitle")}</Text>
      {webhooks.deliveriesLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : webhooks.deliveriesError && webhooks.deliveries.length === 0 ? (
        <View className="gap-2">
          <Text accessibilityRole="alert" className="text-sm text-destructive">
            {webhooks.deliveriesError}
          </Text>
          <Button size="sm" variant="outline" onPress={webhooks.retryDeliveries}>
            <Text>{t("retry")}</Text>
          </Button>
        </View>
      ) : webhooks.deliveries.length === 0 ? (
        <Text className="text-sm text-muted-foreground">{t("webhooks.deliveriesEmpty")}</Text>
      ) : (
        webhooks.deliveries.map((delivery) => (
          <View key={delivery.id} className="gap-2 rounded-lg border border-border p-3">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="flex-1 text-sm font-medium" numberOfLines={1}>
                {delivery.eventType}
              </Text>
              <Badge variant="outline">{delivery.status}</Badge>
            </View>
            <Text className="text-xs text-muted-foreground">
              {delivery.attempts} {t("webhooks.attempts")}
              {delivery.responseCode
                ? ` · ${t("webhooks.responseCode", { code: delivery.responseCode })}`
                : ""}
            </Text>
            {delivery.lastError ? (
              <Text className="text-xs text-destructive" numberOfLines={2}>
                {delivery.lastError}
              </Text>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onPress={() => webhooks.retryDelivery(delivery.id)}
            >
              <Text>{t("webhooks.retry")}</Text>
            </Button>
          </View>
        ))
      )}
    </View>
  );
}
