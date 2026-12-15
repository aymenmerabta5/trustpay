"use client";

import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatCheckoutDate, formatMinor } from "../models";
import type { useInvoiceWorkspace } from "../use-invoice";

function InvoiceRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View className="flex-row items-start justify-between gap-3">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <Text className="flex-1 text-end text-sm">{value}</Text>
    </View>
  );
}

export function InvoiceWorkspaceView(
  ws: ReturnType<typeof useInvoiceWorkspace>,
): React.JSX.Element {
  const { t, invoice } = ws;
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
      refreshControl={
        ws.canRetry ? (
          <RefreshControl refreshing={ws.refreshing} onRefresh={ws.refresh} />
        ) : undefined
      }
    >
      <View className="gap-4 p-5">
        <Button variant="ghost" size="sm" className="self-start" onPress={ws.goBack}>
          {t("invoice.back")}
        </Button>

        <Text className="text-2xl font-bold" accessibilityRole="header">
          {t("invoice.title")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("invoice.description")}</Text>

        {ws.displayedError ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{ws.displayedError}</AlertDescription>
          </Alert>
        ) : null}

        {ws.signedOut ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("invoice.signInTitle")}</CardTitle>
              <CardDescription>{ws.loadError}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button onPress={ws.signIn}>{t("invoice.signIn")}</Button>
            </CardContent>
          </Card>
        ) : ws.loading && !invoice ? (
          <Skeleton className="h-40 w-full" />
        ) : ws.loadError && !invoice ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("invoice.notFound")}</CardTitle>
              <CardDescription>{ws.loadError}</CardDescription>
            </CardHeader>
            {ws.canRetry ? (
              <CardContent>
                <Button variant="outline" disabled={ws.refreshing} onPress={ws.refresh}>
                  {t("invoice.retry")}
                </Button>
              </CardContent>
            ) : null}
          </Card>
        ) : invoice ? (
          <Card>
            <CardHeader>
              <CardTitle>{invoice.number}</CardTitle>
              <CardDescription>{t("invoice.merchant")}</CardDescription>
            </CardHeader>
            <CardContent className="gap-3">
              <Badge variant="secondary" className="self-start">
                {invoice.status}
              </Badge>
              <InvoiceRow
                label={t("invoice.amount")}
                value={formatMinor(invoice.amountMinor, invoice.currency, ws.locale)}
              />
              <InvoiceRow
                label={t("invoice.fee")}
                value={formatMinor(invoice.feeMinor, invoice.currency, ws.locale)}
              />
              <InvoiceRow
                label={t("invoice.net")}
                value={formatMinor(invoice.netMinor, invoice.currency, ws.locale)}
              />
              {invoice.taxMinor !== 0 ? (
                <InvoiceRow
                  label={t("invoice.tax")}
                  value={formatMinor(invoice.taxMinor, invoice.currency, ws.locale)}
                />
              ) : null}
              {invoice.payerEmail ? (
                <InvoiceRow label={t("invoice.payerEmail")} value={invoice.payerEmail} />
              ) : null}
              <InvoiceRow
                label={t("invoice.issued")}
                value={formatCheckoutDate(invoice.paidAt ?? invoice.createdAt, ws.locale)}
              />
              {invoice.dueAt ? (
                <InvoiceRow
                  label={t("invoice.due")}
                  value={formatCheckoutDate(invoice.dueAt, ws.locale)}
                />
              ) : null}

              <Button disabled={ws.pending} isLoading={ws.pending} onPress={ws.share}>
                {ws.pending ? t("invoice.sharing") : t("invoice.share")}
              </Button>
              {ws.shared ? (
                <Text className="text-sm text-muted-foreground">{t("invoice.shared")}</Text>
              ) : null}
              {ws.shareUnavailable ? (
                <Text className="text-sm text-muted-foreground">
                  {t("invoice.shareUnavailable")}
                </Text>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </View>
    </ScrollView>
  );
}
