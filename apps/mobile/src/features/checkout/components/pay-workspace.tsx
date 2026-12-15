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
import { formatMinor } from "../models";
import type { usePayToken } from "../use-pay-token";
import { PayChallengeCard } from "./pay-challenge-card";
import { PayDetailRow as DetailRow } from "./pay-detail-row";
import { PayLinkCard } from "./pay-link-card";

export function PayWorkspace(ws: ReturnType<typeof usePayToken>): React.JSX.Element {
  const { t } = ws;
  const insets = useSafeAreaInsets();
  const result = ws.flow.result;
  const invoiceId = result?.invoiceId ?? null;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        ws.query.canRetry && !result ? (
          <RefreshControl refreshing={ws.query.refreshing} onRefresh={ws.query.refresh} />
        ) : undefined
      }
    >
      <View className="gap-4 p-5">
        <Button variant="ghost" size="sm" className="self-start" onPress={ws.nav.goBack}>
          {t("pay.back")}
        </Button>

        <Text className="text-2xl font-bold" accessibilityRole="header">
          {t("pay.title")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("pay.description")}</Text>

        {ws.flow.displayedError ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{ws.flow.displayedError}</AlertDescription>
          </Alert>
        ) : null}

        {result ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("pay.paidTitle")}</CardTitle>
              <CardDescription>{t("pay.paidDescription")}</CardDescription>
            </CardHeader>
            <CardContent className="gap-3">
              <Badge variant="secondary" className="self-start">
                {result.status}
              </Badge>
              <DetailRow
                label={t("receipt.amount")}
                value={formatMinor(result.amountMinor, result.currency, ws.locale)}
              />
              <DetailRow
                label={t("receipt.fee")}
                value={formatMinor(result.feeMinor, result.currency, ws.locale)}
              />
              <DetailRow
                label={t("receipt.net")}
                value={formatMinor(result.netMinor, result.currency, ws.locale)}
              />
              <DetailRow
                label={t("receipt.reference")}
                value={result.ledgerTransactionId ?? result.id}
              />
              {invoiceId ? (
                <Button variant="outline" onPress={() => ws.nav.openInvoice(invoiceId)}>
                  {t("pay.viewInvoice")}
                </Button>
              ) : null}
              {result.status === "completed" || result.status === "held" ? (
                <Button variant="outline" onPress={ws.nav.reportProblem}>
                  {t("receipt.reportProblem")}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : ws.query.loading && !ws.link ? (
          <Skeleton className="h-40 w-full" />
        ) : ws.query.loadError && !ws.link ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("pay.notFound")}</CardTitle>
              <CardDescription>{ws.query.loadError}</CardDescription>
            </CardHeader>
            {ws.query.canRetry ? (
              <CardContent>
                <Button variant="outline" disabled={ws.query.refreshing} onPress={ws.query.refresh}>
                  {t("pay.retry")}
                </Button>
              </CardContent>
            ) : null}
          </Card>
        ) : ws.link ? (
          <PayLinkCard ws={ws} />
        ) : null}

        {ws.flow.challengeOpen ? <PayChallengeCard ws={ws} /> : null}
      </View>
    </ScrollView>
  );
}
