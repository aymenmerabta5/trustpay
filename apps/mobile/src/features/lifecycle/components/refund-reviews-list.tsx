"use client";

import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { formatMinor, type RefundReviewsView } from "../models";

export function RefundReviewsList({
  reviews,
  t,
}: {
  reviews: RefundReviewsView;
  t: (key: string) => string;
}): React.JSX.Element {
  const { locale } = usePlatformI18n();
  if (reviews.loading && reviews.items.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("refunds.title")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (reviews.error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("refunds.title")}</AlertTitle>
        <AlertDescription>{reviews.error}</AlertDescription>
        <Button variant="outline" size="sm" className="mt-2 self-start" onPress={reviews.retry}>
          {t("common.retry")}
        </Button>
      </Alert>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("refunds.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-4">
        {reviews.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{reviews.displayedError}</AlertDescription>
          </Alert>
        ) : null}
        {reviews.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("refunds.empty")}</Text>
        ) : (
          reviews.items.map((item) => (
            <View key={item.id} className="gap-2 rounded-lg border border-border p-3">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="font-medium" style={{ writingDirection: "ltr" }}>
                  {formatMinor(item.amountMinor, item.currency, locale)}
                </Text>
                <Badge variant="secondary">{t(`status.${item.status}`)}</Badge>
              </View>
              {item.reason ? (
                <Text className="text-sm text-muted-foreground">{item.reason}</Text>
              ) : null}
              {item.status === "requested" ? (
                <View className="flex-row flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={reviews.pending}
                    accessibilityLabel={t("refunds.approve")}
                    onPress={() => reviews.approve(item.id)}
                  >
                    {t("refunds.approve")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={reviews.pending}
                    accessibilityLabel={t("refunds.reject")}
                    onPress={() => reviews.reject(item.id)}
                  >
                    {t("refunds.reject")}
                  </Button>
                </View>
              ) : null}
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
