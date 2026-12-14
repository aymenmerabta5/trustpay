"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { HISTORY_KINDS, SIMULATED_CURRENCIES } from "../model";
import type { TransactionsModel } from "../use-transactions";
import { HistoryRow } from "./history-row";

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

        <Card>
          <CardHeader>
            <CardTitle>{t("transactions.filters")}</CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <Text className="text-sm font-medium">{t("transactions.kindLabel")}</Text>
            <View className="flex-row flex-wrap gap-2">
              <Button
                size="sm"
                variant={model.kind === "" ? "default" : "outline"}
                accessibilityState={{ selected: model.kind === "" }}
                onPress={() => model.setKind("")}
              >
                {t("transactions.allKinds")}
              </Button>
              {HISTORY_KINDS.map((kind) => (
                <Button
                  key={kind}
                  size="sm"
                  variant={model.kind === kind ? "default" : "outline"}
                  accessibilityState={{ selected: model.kind === kind }}
                  onPress={() => model.setKind(kind)}
                >
                  {t(`kinds.${kind}`)}
                </Button>
              ))}
            </View>
            <Text className="text-sm font-medium">{t("transactions.currencyLabel")}</Text>
            <View className="flex-row flex-wrap gap-2">
              <Button
                size="sm"
                variant={model.currency === "" ? "default" : "outline"}
                accessibilityState={{ selected: model.currency === "" }}
                onPress={() => model.setCurrency("")}
              >
                {t("transactions.allCurrencies")}
              </Button>
              {SIMULATED_CURRENCIES.map((currency) => (
                <Button
                  key={currency}
                  size="sm"
                  variant={model.currency === currency ? "default" : "outline"}
                  accessibilityState={{ selected: model.currency === currency }}
                  onPress={() => model.setCurrency(currency)}
                >
                  {currency}
                </Button>
              ))}
            </View>
            <View className="flex-row gap-3">
              <View className="flex-1 gap-1">
                <Text className="text-sm font-medium">{t("transactions.fromLabel")}</Text>
                <Input
                  value={model.from}
                  onChangeText={model.setFrom}
                  accessibilityLabel={t("transactions.fromLabel")}
                  placeholder="YYYY-MM-DD"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={10}
                />
              </View>
              <View className="flex-1 gap-1">
                <Text className="text-sm font-medium">{t("transactions.toLabel")}</Text>
                <Input
                  value={model.to}
                  onChangeText={model.setTo}
                  accessibilityLabel={t("transactions.toLabel")}
                  placeholder="YYYY-MM-DD"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={10}
                />
              </View>
            </View>
            {model.dateError ? (
              <Text accessibilityRole="alert" className="text-sm text-destructive">
                {model.dateError}
              </Text>
            ) : null}
          </CardContent>
        </Card>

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
