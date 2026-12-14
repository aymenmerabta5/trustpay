"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { TransferHistoryView } from "../models";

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
    <>
      <Text className="text-xl font-semibold">{t("history.title")}</Text>
      {history.error ? (
        <Alert variant="destructive">
          <AlertDescription>{history.error}</AlertDescription>
        </Alert>
      ) : null}
      {history.loading && history.items.length === 0 ? (
        <Skeleton className="h-20 w-full" />
      ) : history.items.length === 0 ? (
        <Text className="text-muted-foreground">{t("history.empty")}</Text>
      ) : (
        history.items.map((transfer) => (
          <Card key={transfer.id}>
            <CardContent className="gap-1 py-3">
              <Text>
                {formatMinor(transfer.amountMinor, transfer.currency)} · {transfer.status}
              </Text>
              {transfer.note ? (
                <Text className="text-sm text-muted-foreground">{transfer.note}</Text>
              ) : null}
              <View className="flex-row gap-2">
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
            </CardContent>
          </Card>
        ))
      )}
    </>
  );
}
