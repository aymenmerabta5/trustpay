"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { TransactionsModel } from "../use-transactions";
import { HistoryRow } from "./history-row";
import { TransactionFilters } from "./transaction-filters";

export function TransactionsWorkspace(model: TransactionsModel): React.JSX.Element {
  const t = model.t;
  return (
    <ScrollView
      className="flex-1 bg-background"
      refreshControl={
        <RefreshControl refreshing={model.refreshing && !model.loading} onRefresh={model.refresh} />
      }
    >
      <View className="gap-4 p-5">
        <Text accessibilityRole="header" className="text-2xl font-bold">
          {t("transactions.title")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("transactions.description")}</Text>

        <TransactionFilters model={model} />

        {model.loadError ? (
          <Card>
            <CardHeader>
              <CardTitle>{model.loadError}</CardTitle>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onPress={model.refresh}>
                {t("wallet.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {model.loading && model.items.length === 0 ? (
          <>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </>
        ) : model.items.length === 0 ? (
          model.loadError ? null : (
            <Card>
              <CardHeader>
                <CardTitle>{t("transactions.empty")}</CardTitle>
                <CardDescription>{t("transactions.emptyDescription")}</CardDescription>
              </CardHeader>
            </Card>
          )
        ) : (
          <Card>
            <CardContent>
              {model.items.map((entry) => (
                <HistoryRow
                  key={entry.id}
                  entry={entry}
                  t={t}
                  locale={model.locale}
                  onPress={model.openTransaction}
                />
              ))}
              {model.hasNextPage ? (
                <Button
                  variant="outline"
                  disabled={model.fetchingMore}
                  isLoading={model.fetchingMore}
                  onPress={model.loadMore}
                >
                  {model.fetchingMore ? t("transactions.loadingMore") : t("transactions.loadMore")}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        )}
      </View>
    </ScrollView>
  );
}
