"use client";
import type * as React from "react";
import { ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatWalletAmount, formatWalletDate } from "../model";
import type { TransactionDetailModel } from "../use-transaction-detail";

export function TransactionDetailView(model: TransactionDetailModel): React.JSX.Element {
  const t = model.t;
  const locale = model.locale;
  const detail = model.detail;

  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Button variant="ghost" size="sm" onPress={model.goBack}>
          {t("detail.back")}
        </Button>

        {model.loading && !detail ? (
          <>
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-48 w-full" />
          </>
        ) : model.loadError || !detail ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("detail.unavailable")}</CardTitle>
              <CardDescription>{t("detail.unavailableDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onPress={model.refresh}>
                {t("wallet.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>
                {t(`kinds.${detail.kind}`)} · {t("detail.completed")}
              </CardTitle>
              <CardDescription>{formatWalletDate(detail.createdAt, locale)}</CardDescription>
            </CardHeader>
            <CardContent className="gap-3">
              <View className="flex-row justify-between">
                <Text className="text-muted-foreground">{t("detail.yourAmount")}</Text>
                <Text className="font-semibold">
                  {detail.ownAmountMinor >= 0 ? "+" : ""}
                  {formatWalletAmount(detail.ownAmountMinor, detail.currency, locale)}
                </Text>
              </View>
              <View className="flex-row justify-between">
                <Text className="text-muted-foreground">{t("detail.currency")}</Text>
                <Text className="font-semibold">{detail.currency}</Text>
              </View>
              <View className="flex-row justify-between gap-2">
                <Text className="text-muted-foreground">{t("detail.reference")}</Text>
                <Text className="flex-1 text-end" numberOfLines={2}>
                  {detail.referenceType ?? "—"}
                  {detail.referenceId ? ` · ${detail.referenceId}` : ""}
                </Text>
              </View>
              <Text className="pt-2 font-semibold">{t("detail.entries")}</Text>
              {detail.entries.map((entry) => (
                <View key={entry.id} className="flex-row items-center justify-between gap-2">
                  <View className="min-w-0 flex-col">
                    <Text>
                      {entry.entryKind}
                      {entry.isOwn ? ` · ${t("detail.yours")}` : ""}
                    </Text>
                    <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                      {entry.walletId}
                    </Text>
                  </View>
                  <View className="flex-col items-end">
                    <Text className="font-medium">
                      {formatWalletAmount(entry.amountMinor, entry.currency, locale)}
                    </Text>
                    <Text className="text-xs text-muted-foreground">
                      {t("detail.balanceAfter")}:{" "}
                      {formatWalletAmount(entry.balanceAfterMinor, entry.currency, locale)}
                    </Text>
                  </View>
                </View>
              ))}
            </CardContent>
          </Card>
        )}
      </View>
    </ScrollView>
  );
}
