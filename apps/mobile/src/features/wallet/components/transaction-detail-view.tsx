"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatWalletAmount, formatWalletDate, historyKindLabelKey } from "../model";
import type { TransactionDetailModel } from "../use-transaction-detail";
import { CopyableValue } from "./copyable-value";
import { SignInRequired } from "./sign-in-required";
import { TransactionEntries } from "./transaction-entries";

export function TransactionDetailView(
  model: TransactionDetailModel & { footer?: React.ReactNode },
): React.JSX.Element {
  const t = model.t;
  const locale = model.locale;
  const detail = model.detail;

  if (model.identity.pending) {
    return (
      <View className="flex-1 gap-3 bg-background p-5">
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-48 w-full" />
      </View>
    );
  }
  if (!model.identity.signedIn) {
    return (
      <View className="flex-1 bg-background">
        <View className="p-5 pb-0">
          <Button variant="ghost" size="sm" className="self-start" onPress={model.goBack}>
            {t("detail.back")}
          </Button>
        </View>
        <SignInRequired t={t} />
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={model.refreshing} onRefresh={model.refresh} />}
    >
      <View className="gap-4 p-5 pb-10">
        <Button variant="ghost" size="sm" className="self-start" onPress={model.goBack}>
          {t("detail.back")}
        </Button>

        {model.loading && !detail ? (
          <>
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-48 w-full" />
          </>
        ) : model.loadError || !detail ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertTitle>{t("detail.unavailable")}</AlertTitle>
            <AlertDescription>{t("detail.unavailableDescription")}</AlertDescription>
            <Button className="mt-3 self-start" size="sm" variant="outline" onPress={model.refresh}>
              {t("wallet.retry")}
            </Button>
          </Alert>
        ) : (
          <Card>
            <CardHeader>
              <View className="flex-row flex-wrap items-center justify-between gap-2">
                <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-2">
                  <CardTitle>{t(historyKindLabelKey(detail.kind))}</CardTitle>
                  <Badge variant="secondary">{t("detail.completed")}</Badge>
                </View>
                <Button size="sm" variant="outline" onPress={model.shareReceipt}>
                  {t("detail.share")}
                </Button>
              </View>
              <CardDescription>{formatWalletDate(detail.createdAt, locale)}</CardDescription>
            </CardHeader>
            <CardContent className="gap-4">
              <CopyableValue
                label={t("detail.transactionId")}
                value={detail.transactionId}
                copyLabel={t("detail.copy")}
                copiedLabel={t("detail.copied")}
                copied={model.copiedField === "transaction"}
                copyAccessibilityLabel={`${t("detail.copy")} ${t("detail.transactionId")}`}
                onCopy={() => model.copyField("transaction", detail.transactionId)}
                mono
              />

              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-muted-foreground">{t("detail.yourAmount")}</Text>
                <Text className="font-semibold" style={{ writingDirection: "ltr" }}>
                  {detail.ownAmountMinor >= 0 ? "+" : ""}
                  {formatWalletAmount(detail.ownAmountMinor, detail.currency, locale)}
                </Text>
              </View>
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-muted-foreground">{t("detail.currency")}</Text>
                <Text className="font-semibold">{detail.currency}</Text>
              </View>

              <CopyableValue
                label={t("detail.reference")}
                value={`${detail.referenceType ?? "—"}${
                  detail.referenceId ? ` · ${detail.referenceId}` : ""
                }`}
                copyLabel={t("detail.copy")}
                copiedLabel={t("detail.copied")}
                copied={model.copiedField === "reference"}
                copyAccessibilityLabel={`${t("detail.copy")} ${t("detail.reference")}`}
                onCopy={
                  detail.referenceId
                    ? () => model.copyField("reference", detail.referenceId ?? "")
                    : undefined
                }
                numberOfLines={2}
              />

              <TransactionEntries entries={detail.entries} t={t} locale={locale} />
            </CardContent>
          </Card>
        )}

        {model.footer}
      </View>
    </ScrollView>
  );
}
