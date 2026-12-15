"use client";

import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatMinor } from "../models";
import type { CheckoutLinksWorkspace } from "../use-checkout-links";

export function SessionsList({ ws }: { ws: CheckoutLinksWorkspace }): React.JSX.Element {
  const t = ws.t;
  const { items, loading, error } = ws.sessions;
  return (
    <View className="gap-3">
      <Text className="text-lg font-semibold" accessibilityRole="header">
        {t("sessions.title")}
      </Text>
      {loading ? (
        <Skeleton className="h-24 w-full" />
      ) : error ? (
        <View className="gap-2">
          <Text className="text-sm text-destructive" accessibilityRole="alert">
            {error}
          </Text>
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            disabled={ws.refreshing}
            onPress={ws.refresh}
          >
            {t("sessions.retry")}
          </Button>
        </View>
      ) : items.length === 0 ? (
        <Text className="text-sm text-muted-foreground">{t("sessions.empty")}</Text>
      ) : (
        items.map((session) => (
          <View key={session.id} className="gap-1 border-b border-border pb-3 last:border-b-0">
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <Badge variant="secondary">{session.status}</Badge>
              <Text className="font-medium">
                {formatMinor(session.amountMinor, session.currency, ws.locale)}
              </Text>
            </View>
            <Text className="text-xs text-muted-foreground">
              {`${t("sessions.netLabel")}: ${formatMinor(
                session.netMinor,
                session.currency,
                ws.locale,
              )}`}
            </Text>
            {session.invoiceId ? (
              <Button
                variant="link"
                size="sm"
                className="self-start"
                onPress={() => {
                  if (session.invoiceId) ws.nav.openInvoice(session.invoiceId);
                }}
              >
                {t("sessions.invoiceLink")}
              </Button>
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}
