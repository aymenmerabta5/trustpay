"use client";

import type * as React from "react";
import { Image, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatMinor, payUrlForToken, type PaymentLinkItem } from "../models";
import type { CheckoutLinksWorkspace } from "../use-checkout-links";

export function LinkCard({
  ws,
  link,
}: {
  ws: CheckoutLinksWorkspace;
  link: PaymentLinkItem;
}): React.JSX.Element {
  const t = ws.t;
  const token = link.token ?? link.slug;
  const selected = ws.qr.token === token;
  const copied = ws.links.copiedToken === token;
  const url = payUrlForToken(token, ws.payOrigin);

  return (
    <Card>
      <CardContent className="gap-3">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="flex-1 font-semibold">{link.title}</Text>
          <Badge variant="secondary">{link.status}</Badge>
          {link.oneTime ? <Badge variant="outline">{t("links.oneTimeBadge")}</Badge> : null}
        </View>
        <View className="flex-row justify-between gap-2">
          <Text className="text-sm text-muted-foreground">{t("links.amountLabel")}</Text>
          <Text className="text-sm font-medium">
            {link.amountMinor !== null
              ? formatMinor(link.amountMinor, link.currency, ws.locale)
              : t("links.openAmount")}
          </Text>
        </View>
        <View className="gap-1">
          <Text className="text-sm text-muted-foreground">{t("links.payLinkLabel")}</Text>
          <Text className="text-xs" selectable>
            {url}
          </Text>
        </View>
        <View className="flex-row flex-wrap gap-2">
          <Button variant="outline" size="sm" onPress={() => void ws.links.copy(link)}>
            {copied ? t("links.copied") : t("links.copy")}
          </Button>
          <Button variant="outline" size="sm" onPress={() => void ws.shareLink(link)}>
            {t("links.share")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            accessibilityState={{ expanded: selected }}
            onPress={() => ws.qr.toggle(token)}
          >
            {t("links.qrToggle")}
          </Button>
          {link.status === "active" ? (
            <Button
              variant="outline"
              size="sm"
              disabled={ws.flow.pending}
              onPress={() => ws.flow.deactivate(link.id)}
            >
              {t("links.deactivate")}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={ws.flow.pending}
              onPress={() => ws.flow.reactivate(link.id)}
            >
              {t("links.reactivate")}
            </Button>
          )}
        </View>
        {selected ? (
          <View className="items-start gap-2">
            {ws.qr.loading && !ws.qr.dataUrl ? (
              <Skeleton className="size-36" />
            ) : ws.qr.dataUrl ? (
              <Image
                source={{ uri: ws.qr.dataUrl }}
                style={{ width: 144, height: 144 }}
                accessibilityLabel={t("links.qrAlt")}
                resizeMode="contain"
              />
            ) : null}
            {ws.qr.error ? (
              <View className="gap-1">
                <Text className="text-sm text-destructive" accessibilityRole="alert">
                  {ws.qr.error}
                </Text>
                <Button variant="link" size="sm" className="self-start" onPress={ws.qr.refresh}>
                  {t("links.retry")}
                </Button>
              </View>
            ) : null}
            <Text className="text-xs" selectable>
              {url}
            </Text>
          </View>
        ) : null}
      </CardContent>
    </Card>
  );
}
