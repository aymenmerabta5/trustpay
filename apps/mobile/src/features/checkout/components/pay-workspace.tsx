"use client";

import type * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor, isLinkExpired } from "../models";
import type { usePayToken } from "../use-pay-token";

export function PayWorkspace(ws: ReturnType<typeof usePayToken>): React.JSX.Element {
  const { t, link } = ws;
  const expired = link ? isLinkExpired(link) : false;
  const closed = !link || link.status !== "active" || expired;

  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{t("pay.title")}</Text>
        <Text className="text-sm text-muted-foreground">{t("pay.description")}</Text>

        {ws.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{ws.displayedError}</AlertDescription>
          </Alert>
        ) : null}

        {ws.result ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("pay.paidTitle")}</CardTitle>
              <CardDescription>{t("pay.paidDescription")}</CardDescription>
            </CardHeader>
            <CardContent className="gap-2">
              <Text>
                {`${t("receipt.amount")}: ${formatMinor(ws.result.amountMinor, ws.result.currency)}`}
              </Text>
              <Text>
                {`${t("receipt.fee")}: ${formatMinor(ws.result.feeMinor, ws.result.currency)}`}
              </Text>
              <Text>
                {`${t("receipt.net")}: ${formatMinor(ws.result.netMinor, ws.result.currency)}`}
              </Text>
              <Text>
                {`${t("receipt.reference")}: ${ws.result.ledgerTransactionId ?? ws.result.id}`}
              </Text>
              {ws.result.invoiceId ? (
                <Text className="text-sm text-muted-foreground">
                  {`${t("pay.invoiceReady")}: ${ws.result.invoiceId}`}
                </Text>
              ) : null}
            </CardContent>
          </Card>
        ) : ws.loading && !link ? (
          <Skeleton className="h-40 w-full" />
        ) : ws.loadError && !link ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("pay.notFound")}</CardTitle>
              <CardDescription>{ws.loadError}</CardDescription>
            </CardHeader>
          </Card>
        ) : link ? (
          <Card>
            <CardHeader>
              <CardTitle>{link.title}</CardTitle>
              <CardDescription>
                {closed
                  ? expired
                    ? t("pay.expiredTitle")
                    : t("pay.closedTitle")
                  : (link.description ?? t("pay.description"))}
              </CardDescription>
            </CardHeader>
            <CardContent className="gap-3">
              {link.merchantSlug ? (
                <Text>{`${t("pay.merchant")}: ${link.merchantSlug}`}</Text>
              ) : null}
              <Text>
                {`${t("pay.amount")}: ${
                  link.amountMinor !== null
                    ? formatMinor(link.amountMinor, link.currency)
                    : ws.amountMinor !== null
                      ? formatMinor(ws.amountMinor, link.currency)
                      : "—"
                }`}
              </Text>
              {!closed ? (
                <>
                  {ws.needsAmount ? (
                    <Input
                      value={ws.amount}
                      onChangeText={ws.setAmount}
                      placeholder={t("pay.amountLabel")}
                      keyboardType="decimal-pad"
                    />
                  ) : null}
                  <Input
                    value={ws.guestEmail}
                    onChangeText={ws.setGuestEmail}
                    placeholder={t("pay.guestEmailLabel")}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoComplete="email"
                  />
                  <Text className="text-xs text-muted-foreground">{t("pay.guestEmailHint")}</Text>
                  <Button disabled={ws.pending} isLoading={ws.pending} onPress={ws.pay}>
                    {ws.pending ? t("pay.paying") : t("pay.pay")}
                  </Button>
                </>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {ws.challengeOpen ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("challenge.title")}</CardTitle>
              <CardDescription>{t("challenge.description")}</CardDescription>
            </CardHeader>
            <CardContent className="gap-2">
              <Button disabled={ws.pending} isLoading={ws.pending} onPress={ws.completeChallenge}>
                {t("challenge.continue")}
              </Button>
              <Button variant="outline" disabled={ws.pending} onPress={ws.cancelChallenge}>
                {t("challenge.cancel")}
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </View>
    </ScrollView>
  );
}
