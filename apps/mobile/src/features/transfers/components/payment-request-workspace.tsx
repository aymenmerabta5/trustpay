"use client";

import type * as React from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime, formatMinor, type PaymentRequestView } from "../models";
import { DetailRow } from "./detail-row";
import { RiskChallengeDialog } from "./risk-challenge-dialog";
import { StatusBadge } from "./status-badge";

/**
 * Request-token screen (`/request/<token>`): pay or decline a money request
 * opened from a shared link, with status/expiry/paid handling.
 */
export function PaymentRequestWorkspace({
  request,
  loading,
  loadError,
  canRetry,
  refreshing,
  pending,
  challengeOpen,
  displayedError,
  pay,
  decline,
  completeChallenge,
  cancelChallenge,
  retry,
  t,
}: PaymentRequestView & { t: (key: string) => string }): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const payable = request?.status === "pending";
  const title = !request
    ? t("requestPay.title")
    : request.status === "paid"
      ? t("requestPay.paidTitle")
      : request.status === "expired"
        ? t("requestPay.expiredTitle")
        : request.status !== "pending"
          ? t("requestPay.closedTitle")
          : t("requestPay.title");
  const description = !request
    ? t("requestPay.description")
    : request.status === "paid"
      ? t("requestPay.paidDescription")
      : request.status === "expired"
        ? t("requestPay.expiredDescription")
        : request.status !== "pending"
          ? t("requestPay.closedDescription")
          : t("requestPay.description");

  return (
    <>
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom }}
        refreshControl={
          !request && canRetry && !loading ? (
            <RefreshControl refreshing={refreshing} onRefresh={retry} />
          ) : undefined
        }
      >
        <View className="gap-4 p-5">
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {t("requestPay.title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("requestPay.description")}</Text>

          {displayedError ? (
            <Alert variant="destructive" accessibilityRole="alert">
              <AlertTitle>{t("errors.generic")}</AlertTitle>
              <AlertDescription>{displayedError}</AlertDescription>
            </Alert>
          ) : null}

          {loading && !request ? (
            <Skeleton className="h-40 w-full" />
          ) : loadError && !request ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("requestPay.notFound")}</CardTitle>
                <CardDescription>{loadError}</CardDescription>
              </CardHeader>
              {canRetry ? (
                <CardContent>
                  <Button variant="outline" isLoading={refreshing} onPress={retry}>
                    {t("requestPay.retry")}
                  </Button>
                </CardContent>
              ) : null}
            </Card>
          ) : request ? (
            <Card>
              <CardHeader className="gap-2">
                <CardTitle>{title}</CardTitle>
                <View className="flex-row">
                  <StatusBadge status={request.status} t={t} />
                </View>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
              <CardContent className="gap-3">
                <DetailRow label={t("requestPay.requestedBy")} value={request.requesterUserId} />
                <DetailRow
                  label={t("requestPay.amount")}
                  value={formatMinor(request.amountMinor, request.currency)}
                  ltr
                />
                {request.note ? (
                  <DetailRow label={t("requestPay.note")} value={request.note} />
                ) : null}
                {request.expiresAt ? (
                  <DetailRow
                    label={t("requestPay.expires")}
                    value={formatDateTime(request.expiresAt)}
                    ltr
                  />
                ) : null}
                {payable ? (
                  <View className="gap-2">
                    <Button disabled={pending} isLoading={pending} onPress={pay}>
                      {pending ? t("requestPay.paying") : t("requestPay.pay")}
                    </Button>
                    <Button variant="outline" disabled={pending} onPress={decline}>
                      {t("requestPay.decline")}
                    </Button>
                  </View>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </View>
      </ScrollView>
      <RiskChallengeDialog
        open={challengeOpen}
        pending={pending}
        t={t}
        onContinue={completeChallenge}
        onCancel={cancelChallenge}
      />
    </>
  );
}
