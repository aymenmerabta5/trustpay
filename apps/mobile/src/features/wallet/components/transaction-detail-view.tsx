"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Badge } from "@/components/ui/badge";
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
    <ScrollView
      className="flex-1 bg-background"
      refreshControl={<RefreshControl refreshing={model.refreshing} onRefresh={model.refresh} />}
    >
      <View className="gap-4 p-5">
        <Button variant="ghost" size="sm" className="self-start" onPress={model.goBack}>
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
              <View className="flex-row flex-wrap items-center gap-2">
                <CardTitle>{t(`kinds.${detail.kind}`)}</CardTitle>
                <Badge variant="secondary">{t("detail.completed")}</Badge>
              </View>
              <CardDescription>{formatWalletDate(detail.createdAt, locale)}</CardDescription>
            </CardHeader>
            <CardContent className="gap-4">
              <View className="gap-1">
                <Text className="text-sm text-muted-foreground">{t("detail.transactionId")}</Text>
                <View className="flex-row items-center gap-2">
                  <Text className="min-w-0 flex-1 font-mono text-sm" selectable numberOfLines={1}>
                    {detail.transactionId}
                  </Text>
                  <Button
                    size="sm"
                    variant="outline"
                    accessibilityLabel={`${t("detail.copy")} ${t("detail.transactionId")}`}
                    onPress={() => model.copyField("transaction", detail.transactionId)}
                  >
                    {model.copiedField === "transaction" ? t("detail.copied") : t("detail.copy")}
                  </Button>
                </View>
              </View>

              <View className="flex-row justify-between gap-2">
                <Text className="text-muted-foreground">{t("detail.yourAmount")}</Text>
                <Text className="font-semibold">
                  {detail.ownAmountMinor >= 0 ? "+" : ""}
                  {formatWalletAmount(detail.ownAmountMinor, detail.currency, locale)}
                </Text>
              </View>
              <View className="flex-row justify-between gap-2">
                <Text className="text-muted-foreground">{t("detail.currency")}</Text>
                <Text className="font-semibold">{detail.currency}</Text>
              </View>
              <View className="gap-1">
                <Text className="text-sm text-muted-foreground">{t("detail.reference")}</Text>
                <View className="flex-row items-center gap-2">
                  <Text className="min-w-0 flex-1 text-sm" numberOfLines={2}>
                    {detail.referenceType ?? "—"}
                    {detail.referenceId ? ` · ${detail.referenceId}` : ""}
                  </Text>
                  {detail.referenceId ? (
                    <Button
                      size="sm"
                      variant="outline"
                      accessibilityLabel={`${t("detail.copy")} ${t("detail.reference")}`}
                      onPress={() => model.copyField("reference", detail.referenceId ?? "")}
                    >
                      {model.copiedField === "reference" ? t("detail.copied") : t("detail.copy")}
                    </Button>
                  ) : null}
                </View>
              </View>

              <Text className="pt-2 font-semibold">{t("detail.entries")}</Text>
              {detail.entries.map((entry) => (
                <View key={entry.id} className="gap-2 border-b border-border pb-3 last:border-0">
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="min-w-0 flex-row items-center gap-2">
                      <Text>{entry.entryKind}</Text>
                      {entry.isOwn ? <Badge variant="outline">{t("detail.yours")}</Badge> : null}
                    </View>
                    <Text className="font-medium">
                      {formatWalletAmount(entry.amountMinor, entry.currency, locale)}
                    </Text>
                  </View>
                  <View className="flex-row items-center justify-between gap-2">
                    <Text
                      className="min-w-0 flex-1 text-xs text-muted-foreground"
                      ellipsizeMode="middle"
                      numberOfLines={1}
                      selectable
                    >
                      {entry.walletId}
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
