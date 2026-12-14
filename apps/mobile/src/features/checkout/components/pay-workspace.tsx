"use client";

import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { RiskStepUpCard } from "@/features/risk/components/risk-step-up-card";
import { formatCheckoutDate, formatMinor, isLinkExpired } from "../models";
import type { usePayToken } from "../use-pay-token";

function DetailRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View className="flex-row items-start justify-between gap-3">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <Text className="flex-1 text-end text-sm">{value}</Text>
    </View>
  );
}

export function PayWorkspace(ws: ReturnType<typeof usePayToken>): React.JSX.Element {
  const { t, link } = ws;
  const expired = link ? isLinkExpired(link) : false;
  const closed = !link || link.status !== "active" || expired;
  const result = ws.flow.result;
  const invoiceId = result?.invoiceId ?? null;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 p-5 pb-10"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        ws.query.canRetry && !result ? (
          <RefreshControl refreshing={ws.query.refreshing} onRefresh={ws.query.refresh} />
        ) : undefined
      }
    >
      <Button variant="ghost" size="sm" className="self-start" onPress={ws.nav.goBack}>
        {t("pay.back")}
      </Button>

      <Text className="text-2xl font-bold" accessibilityRole="header">
        {t("pay.title")}
      </Text>
      <Text className="text-sm text-muted-foreground">{t("pay.description")}</Text>

      {ws.flow.displayedError ? (
        <Alert variant="destructive">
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
          </CardContent>
        </Card>
      ) : ws.query.loading && !link ? (
        <Skeleton className="h-40 w-full" />
      ) : ws.query.loadError && !link ? (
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
      ) : link ? (
        <Card>
          <CardHeader>
            <CardTitle>{link.title}</CardTitle>
            <CardDescription>{link.description ?? t("pay.description")}</CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            <View className="flex-row flex-wrap items-center gap-2">
              <Badge variant="secondary">{link.status}</Badge>
              {closed ? (
                <Badge variant="outline">
                  {expired ? t("pay.expiredTitle") : t("pay.closedTitle")}
                </Badge>
              ) : null}
              {link.oneTime ? <Badge variant="outline">{t("links.oneTimeBadge")}</Badge> : null}
            </View>

            {link.merchantSlug ? (
              <DetailRow label={t("pay.merchant")} value={link.merchantSlug} />
            ) : null}
            <DetailRow
              label={t("pay.amount")}
              value={
                link.amountMinor !== null
                  ? formatMinor(link.amountMinor, link.currency, ws.locale)
                  : ws.amount.minor !== null
                    ? formatMinor(ws.amount.minor, link.currency, ws.locale)
                    : t("pay.openAmount")
              }
            />
            {link.expiresAt ? (
              <DetailRow
                label={t("pay.expires")}
                value={formatCheckoutDate(link.expiresAt, ws.locale)}
              />
            ) : null}

            {!closed ? (
              <>
                {ws.amount.needsInput ? (
                  <View className="gap-2">
                    <Text className="text-sm font-medium">{t("pay.amountLabel")}</Text>
                    <Input
                      value={ws.amount.value}
                      onChangeText={ws.amount.set}
                      placeholder="50.00"
                      keyboardType="decimal-pad"
                      maxLength={18}
                      accessibilityLabel={t("pay.amountLabel")}
                    />
                    {ws.amount.error ? (
                      <Text accessibilityRole="alert" className="text-sm text-destructive">
                        {ws.amount.error}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                <View className="gap-2">
                  <Text className="text-sm font-medium">{t("pay.guestEmailLabel")}</Text>
                  <Input
                    value={ws.email.value}
                    onChangeText={ws.email.set}
                    placeholder="you@example.com"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    autoComplete="email"
                    textContentType="emailAddress"
                    returnKeyType="go"
                    onSubmitEditing={ws.flow.pay}
                    accessibilityLabel={t("pay.guestEmailLabel")}
                  />
                  {ws.email.error ? (
                    <Text accessibilityRole="alert" className="text-sm text-destructive">
                      {ws.email.error}
                    </Text>
                  ) : (
                    <Text className="text-xs text-muted-foreground">{t("pay.guestEmailHint")}</Text>
                  )}
                </View>

                <Button
                  disabled={ws.flow.pending || ws.email.error !== null}
                  isLoading={ws.flow.pending}
                  onPress={ws.flow.pay}
                >
                  {ws.flow.pending ? t("pay.paying") : t("pay.pay")}
                </Button>
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {ws.flow.challengeOpen && ws.risk.challengeId ? (
        <RiskStepUpCard
          model={ws.risk.challenge}
          demoCode={ws.risk.demoCode}
          onContinue={ws.flow.completeChallenge}
          onCancel={ws.flow.cancelChallenge}
          resumePending={ws.flow.pending}
        />
      ) : ws.flow.challengeOpen ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("challenge.title")}</CardTitle>
            <CardDescription>{t("challenge.description")}</CardDescription>
          </CardHeader>
          <CardContent className="gap-2">
            <Button
              disabled={ws.flow.pending}
              isLoading={ws.flow.pending}
              onPress={ws.flow.completeChallenge}
            >
              {t("challenge.continue")}
            </Button>
            <Button variant="outline" disabled={ws.flow.pending} onPress={ws.flow.cancelChallenge}>
              {t("challenge.cancel")}
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </ScrollView>
  );
}
