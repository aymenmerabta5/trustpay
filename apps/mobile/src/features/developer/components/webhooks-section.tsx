"use client";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { ConfirmDialog, type ConfirmRequest } from "./confirm-dialog";
import { WebhookDeliveries } from "./webhook-deliveries";
import type { DeveloperWorkspaceModel } from "../use-developer-workspace";

export function WebhooksSection({ model }: { model: DeveloperWorkspaceModel }): React.JSX.Element {
  const { t, pending, webhooks } = model;
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  function requestDelete(endpointId: string): void {
    setConfirm({
      title: t("webhooks.deleteConfirmTitle"),
      description: t("webhooks.deleteConfirmDescription"),
      confirmLabel: t("webhooks.delete"),
      cancelLabel: t("apiKeys.cancel"),
      destructive: true,
      onConfirm: () => webhooks.remove(endpointId),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("webhooks.title")}</CardTitle>
        <CardDescription>{t("webhooks.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <Text className="text-sm font-medium">{t("webhooks.urlLabel")}</Text>
        <Input
          value={webhooks.url}
          onChangeText={webhooks.setUrl}
          placeholder={t("webhooks.urlPlaceholder")}
          editable={!pending}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={2048}
          style={{ textAlign: "left" }}
          accessibilityLabel={t("webhooks.urlLabel")}
        />
        <Text className="text-sm font-medium">{t("webhooks.eventsLabel")}</Text>
        <Input
          value={webhooks.events}
          onChangeText={webhooks.setEvents}
          editable={!pending}
          autoCapitalize="none"
          autoCorrect={false}
          style={{ textAlign: "left" }}
          accessibilityLabel={t("webhooks.eventsLabel")}
        />
        <Text className="text-xs text-muted-foreground">{t("webhooks.eventsHint")}</Text>
        <Text className="text-sm font-medium">{t("webhooks.descriptionLabel")}</Text>
        <Input
          value={webhooks.description}
          onChangeText={webhooks.setDescription}
          editable={!pending}
          maxLength={500}
          accessibilityLabel={t("webhooks.descriptionLabel")}
        />
        <Button
          disabled={pending || webhooks.url.trim() === ""}
          isLoading={pending}
          onPress={webhooks.submit}
        >
          <Text>{t("webhooks.create")}</Text>
        </Button>
        {webhooks.loading ? (
          <Skeleton className="h-20 w-full" />
        ) : webhooks.error && webhooks.items.length === 0 ? (
          <View className="gap-2">
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {webhooks.error}
            </Text>
            <Button size="sm" variant="outline" onPress={webhooks.retry}>
              <Text>{t("retry")}</Text>
            </Button>
          </View>
        ) : webhooks.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("webhooks.empty")}</Text>
        ) : (
          webhooks.items.map((endpoint) => {
            const selected = webhooks.selectedEndpointId === endpoint.id;
            return (
              <View key={endpoint.id} className="gap-2">
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={endpoint.url}
                  onPress={() => webhooks.selectEndpoint(endpoint.id)}
                  className={cn(
                    "gap-2 rounded-lg border p-3",
                    selected ? "border-primary bg-accent" : "border-border",
                  )}
                >
                  <Text className="font-medium" numberOfLines={1}>
                    {endpoint.url}
                  </Text>
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Badge variant="outline">{endpoint.status}</Badge>
                    {selected ? <Badge>{t("webhooks.selected")}</Badge> : null}
                    <Text className="text-xs text-muted-foreground">
                      {endpoint.events.join(", ")}
                    </Text>
                  </View>
                  {endpoint.description ? (
                    <Text className="text-sm text-muted-foreground">{endpoint.description}</Text>
                  ) : null}
                </Pressable>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onPress={() => requestDelete(endpoint.id)}
                >
                  <Text>{t("webhooks.delete")}</Text>
                </Button>
              </View>
            );
          })
        )}
        <WebhookDeliveries model={model} />
      </CardContent>
      <ConfirmDialog request={confirm} onDismiss={() => setConfirm(null)} />
    </Card>
  );
}
