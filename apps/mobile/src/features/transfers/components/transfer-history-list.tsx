"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { TransferHistoryView } from "../models";
import { StatusBadge } from "./status-badge";

export function TransferHistoryList({
  history,
  pending,
  t,
}: {
  history: TransferHistoryView;
  pending: boolean;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="text-xl font-semibold">
        {t("history.title")}
      </Text>

      {history.error ? (
        <Alert variant="destructive" accessibilityRole="alert">
          <AlertDescription>{history.error}</AlertDescription>
          <Button size="sm" variant="outline" className="mt-3" onPress={history.refresh}>
            {t("history.retry")}
          </Button>
        </Alert>
      ) : null}

      {history.loading && history.items.length === 0 ? (
        <>
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </>
      ) : history.items.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("history.empty")}</CardTitle>
            <CardDescription>{t("send.description")}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        history.items.map((transfer) => (
          <Card key={transfer.id}>
            <CardContent className="gap-2 py-3">
              <View className="flex-row items-start justify-between gap-2">
                <Text className="flex-1 font-medium" numberOfLines={2}>
                  {transfer.recipientIdentifier ?? transfer.recipientUserId}
                </Text>
                <StatusBadge status={transfer.status} t={t} />
              </View>
              <Text className="text-sm text-muted-foreground">
                {formatMinor(transfer.amountMinor, transfer.currency)}
                {transfer.note ? ` · ${transfer.note}` : ""}
              </Text>
              {transfer.status === "pending" || transfer.status === "held" ? (
                <View className="flex-row flex-wrap gap-2">
                  {transfer.status === "pending" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onPress={() => history.cancelTransfer(transfer.id)}
                    >
                      {t("history.cancel")}
                    </Button>
                  ) : null}
                  {transfer.status === "held" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onPress={() => history.confirmTransfer(transfer.id)}
                    >
                      {t("history.confirmReceipt")}
                    </Button>
                  ) : null}
                </View>
              ) : null}
            </CardContent>
          </Card>
        ))
      )}
    </View>
  );
}
