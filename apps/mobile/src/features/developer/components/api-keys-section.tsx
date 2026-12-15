"use client";
import { useState } from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { ConfirmDialog, type ConfirmRequest } from "./confirm-dialog";
import type { DeveloperWorkspaceModel } from "../use-developer-workspace";

export function ApiKeysSection({ model }: { model: DeveloperWorkspaceModel }): React.JSX.Element {
  const { t, pending, apiKeys } = model;
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  function requestConfirmation(action: "rotate" | "revoke", keyId: string): void {
    setConfirm({
      title:
        action === "rotate" ? t("apiKeys.rotateConfirmTitle") : t("apiKeys.revokeConfirmTitle"),
      description:
        action === "rotate"
          ? t("apiKeys.rotateConfirmDescription")
          : t("apiKeys.revokeConfirmDescription"),
      confirmLabel: t("apiKeys.confirm"),
      cancelLabel: t("apiKeys.cancel"),
      destructive: action === "revoke",
      onConfirm: () => (action === "rotate" ? apiKeys.rotate(keyId) : apiKeys.revoke(keyId)),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("apiKeys.title")}</CardTitle>
        <CardDescription>{t("apiKeys.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <Text className="text-sm font-medium">{t("apiKeys.nameLabel")}</Text>
        <Input
          value={apiKeys.name}
          onChangeText={apiKeys.setName}
          placeholder={t("apiKeys.namePlaceholder")}
          editable={!pending}
          maxLength={200}
          accessibilityLabel={t("apiKeys.nameLabel")}
        />
        <Text className="text-sm font-medium">{t("apiKeys.scopesLabel")}</Text>
        <Input
          value={apiKeys.scopes}
          onChangeText={apiKeys.setScopes}
          editable={!pending}
          autoCapitalize="none"
          autoCorrect={false}
          style={{ textAlign: "left" }}
          accessibilityLabel={t("apiKeys.scopesLabel")}
        />
        <Text className="text-xs text-muted-foreground">{t("apiKeys.scopesHint")}</Text>
        <Button
          disabled={pending || apiKeys.name.trim() === ""}
          isLoading={pending}
          onPress={apiKeys.submit}
        >
          <Text>{t("apiKeys.create")}</Text>
        </Button>
        {apiKeys.loading ? (
          <Skeleton className="h-20 w-full" />
        ) : apiKeys.error && apiKeys.items.length === 0 ? (
          <View className="gap-2">
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {apiKeys.error}
            </Text>
            <Button size="sm" variant="outline" onPress={apiKeys.retry}>
              <Text>{t("retry")}</Text>
            </Button>
          </View>
        ) : apiKeys.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("apiKeys.empty")}</Text>
        ) : (
          apiKeys.items.map((key) => (
            <View key={key.id} className="gap-2 rounded-lg border border-border p-3">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="flex-1 font-medium" numberOfLines={1}>
                  {key.name}
                </Text>
                <Badge variant={key.status === "active" ? "secondary" : "outline"}>
                  {key.status}
                </Badge>
              </View>
              <Text className="font-mono text-xs text-muted-foreground">
                {key.keyPrefix}… · {key.scopes.join(", ")}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending || key.status !== "active"}
                  onPress={() => requestConfirmation("rotate", key.id)}
                >
                  <Text>{t("apiKeys.rotate")}</Text>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending || key.status !== "active"}
                  onPress={() => requestConfirmation("revoke", key.id)}
                >
                  <Text>{t("apiKeys.revoke")}</Text>
                </Button>
              </View>
            </View>
          ))
        )}
      </CardContent>
      <ConfirmDialog request={confirm} onDismiss={() => setConfirm(null)} />
    </Card>
  );
}
