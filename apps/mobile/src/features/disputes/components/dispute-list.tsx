"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor, type DisputeListView } from "../models";

export function DisputeList({
  list,
  t,
}: {
  list: DisputeListView;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <>
      <Text className="text-xl font-semibold">{t("list.title")}</Text>
      {list.error ? (
        <Alert variant="destructive">
          <AlertDescription>{list.error}</AlertDescription>
        </Alert>
      ) : null}
      {list.loading && list.items.length === 0 ? (
        <Skeleton className="h-20 w-full" />
      ) : list.items.length === 0 ? (
        <Text className="text-muted-foreground">{t("list.empty")}</Text>
      ) : (
        list.items.map((dispute) => (
          <Card key={dispute.id}>
            <CardContent className="gap-1 py-3">
              <Text>
                {formatMinor(dispute.amountMinor, dispute.currency)} ·{" "}
                {t(`status.${dispute.status}`)}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {t(`reasons.${dispute.reasonCode}`)}
              </Text>
              <View className="flex-row gap-2">
                <Button size="sm" variant="outline" onPress={() => list.openDispute(dispute.id)}>
                  {t("open.viewDispute")}
                </Button>
              </View>
            </CardContent>
          </Card>
        ))
      )}
    </>
  );
}
