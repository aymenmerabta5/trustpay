"use client";
import type * as React from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { TransactionsModel } from "../use-transactions";
import { HistoryRow } from "./history-row";
import { SignInRequired } from "./sign-in-required";
import { TransactionFilters } from "./transaction-filters";

export function TransactionsWorkspace(model: TransactionsModel): React.JSX.Element {
  const t = model.t;

  if (model.identity.pending) {
    return (
      <View className="flex-1 gap-3 bg-background p-5">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </View>
    );
  }
  if (!model.identity.signedIn) return <SignInRequired t={t} />;

  return (
    <FlatList
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerClassName="p-5 pb-10"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={model.history.items}
      keyExtractor={(entry) => entry.id}
      renderItem={({ item }) => (
        <HistoryRow entry={item} t={t} locale={model.locale} onPress={model.openTransaction} />
      )}
      ItemSeparatorComponent={() => <View className="h-px bg-border" />}
      ListHeaderComponent={
        <View className="gap-3 pb-2">
          <View className="gap-1">
            <Text accessibilityRole="header" className="text-2xl font-bold">
              {t("transactions.title")}
            </Text>
            <Text className="text-sm text-muted-foreground">{t("transactions.description")}</Text>
          </View>

          <TransactionFilters model={model} />

          {model.history.loadError ? (
            <Alert variant="destructive" accessibilityRole="alert">
              <AlertTitle>{model.history.loadError}</AlertTitle>
              <Button
                className="mt-3 self-start"
                size="sm"
                variant="outline"
                onPress={model.history.refresh}
              >
                {t("wallet.retry")}
              </Button>
            </Alert>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        model.history.loading ? (
          <View className="gap-3 pt-1">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </View>
        ) : model.history.loadError ? null : (
          <Card>
            <CardHeader>
              <CardTitle>{t("transactions.empty")}</CardTitle>
              <CardDescription>{t("transactions.emptyDescription")}</CardDescription>
            </CardHeader>
          </Card>
        )
      }
      ListFooterComponent={
        model.history.hasNextPage ? (
          <View className="pt-4">
            <Button
              variant="outline"
              disabled={model.history.fetchingMore}
              isLoading={model.history.fetchingMore}
              onPress={model.history.loadMore}
            >
              {model.history.fetchingMore
                ? t("transactions.loadingMore")
                : t("transactions.loadMore")}
            </Button>
          </View>
        ) : null
      }
      onEndReached={model.history.loadMore}
      onEndReachedThreshold={0.4}
      refreshControl={
        <RefreshControl
          refreshing={model.history.refreshing && !model.history.loading}
          onRefresh={model.history.refresh}
        />
      }
    />
  );
}
