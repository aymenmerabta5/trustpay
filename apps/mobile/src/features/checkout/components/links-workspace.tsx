"use client";

import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { payUrlForToken } from "../models";
import type { CheckoutLinksWorkspace } from "../use-checkout-links";
import { LinkCard } from "./link-card";
import { LinkCreateForm } from "./link-create-form";
import { SessionsList } from "./sessions-list";

export function LinksWorkspace(ws: CheckoutLinksWorkspace): React.JSX.Element {
  const t = ws.t;
  const insets = useSafeAreaInsets();
  const created = ws.created;
  const createdUrl = created ? payUrlForToken(created.token ?? created.slug, ws.payOrigin) : null;
  const createdToken = created ? (created.token ?? created.slug) : null;
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        ws.auth.signedOut ? undefined : (
          <RefreshControl refreshing={ws.refreshing} onRefresh={ws.refresh} />
        )
      }
    >
      <View className="gap-4 p-5">
        <Button variant="ghost" size="sm" className="self-start" onPress={ws.nav.goBack}>
          {t("links.back")}
        </Button>

        <Text className="text-2xl font-bold" accessibilityRole="header">
          {t("links.title")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("links.description")}</Text>

        <Button variant="outline" onPress={ws.nav.openScan}>
          {t("links.openScan")}
        </Button>

        {ws.flow.displayedError ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{ws.flow.displayedError}</AlertDescription>
          </Alert>
        ) : null}
        {ws.links.error ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertDescription>{ws.links.error}</AlertDescription>
            <Button
              variant="outline"
              size="sm"
              className="mt-2 self-start"
              disabled={ws.refreshing}
              onPress={ws.refresh}
            >
              {t("links.retry")}
            </Button>
          </Alert>
        ) : null}

        {ws.auth.signedOut ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("links.signInTitle")}</CardTitle>
              <CardDescription>{t("links.signInDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button onPress={ws.auth.signIn}>{t("links.signIn")}</Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <LinkCreateForm ws={ws} />

            {created && createdUrl ? (
              <Alert>
                <AlertTitle>{t("links.createdTitle")}</AlertTitle>
                <AlertDescription selectable>{createdUrl}</AlertDescription>
                <View className="mt-2 flex-row flex-wrap gap-2">
                  <Button variant="outline" size="sm" onPress={() => void ws.links.copy(created)}>
                    {ws.links.copiedToken === createdToken ? t("links.copied") : t("links.copy")}
                  </Button>
                  <Button variant="outline" size="sm" onPress={() => void ws.shareLink(created)}>
                    {t("links.share")}
                  </Button>
                </View>
              </Alert>
            ) : null}

            <View className="gap-3">
              <Text className="text-lg font-semibold" accessibilityRole="header">
                {t("links.listTitle")}
              </Text>
              {ws.links.loading ? (
                <Skeleton className="h-32 w-full" />
              ) : ws.links.items.length === 0 ? (
                ws.links.error ? null : (
                  <View className="gap-1">
                    <Text className="text-sm font-medium">{t("links.empty")}</Text>
                    <Text className="text-sm text-muted-foreground">
                      {t("links.emptyDescription")}
                    </Text>
                  </View>
                )
              ) : (
                ws.links.items.map((link) => <LinkCard key={link.id} ws={ws} link={link} />)
              )}
            </View>

            <SessionsList ws={ws} />
          </>
        )}
      </View>
    </ScrollView>
  );
}
