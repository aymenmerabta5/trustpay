"use client";
import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { HistoryEntry } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";
import { HistoryRow } from "./history-row";

interface RecentActivityCardProps {
  entries: HistoryEntry[];
  loading: boolean;
  error: boolean;
  t: WalletTranslator;
  locale: string;
  onRetry(): void;
  onOpen(transactionId: string): void;
  onOpenAll(): void;
}

export function RecentActivityCard({
  entries,
  loading,
  error,
  t,
  locale,
  onRetry,
  onOpen,
  onOpenAll,
}: RecentActivityCardProps): React.JSX.Element {
  const empty = !loading && entries.length === 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("wallet.recentActivity")}</CardTitle>
        <CardDescription>{t("wallet.recentActivityDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {loading ? (
          <>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </>
        ) : error && entries.length === 0 ? (
          <View className="gap-2">
            <Text className="text-sm text-muted-foreground">{t("transactions.unavailable")}</Text>
            <Button className="self-start" size="sm" variant="outline" onPress={onRetry}>
              {t("wallet.retry")}
            </Button>
          </View>
        ) : empty ? (
          <View className="gap-1">
            <Text className="text-sm font-medium">{t("wallet.noActivity")}</Text>
            <Text className="text-sm text-muted-foreground">
              {t("wallet.noActivityDescription")}
            </Text>
          </View>
        ) : (
          <>
            {entries.map((entry, index) => (
              <HistoryRow
                key={entry.id}
                entry={entry}
                t={t}
                locale={locale}
                onPress={onOpen}
                className={index < entries.length - 1 ? "border-b border-border" : undefined}
              />
            ))}
            <Button variant="outline" onPress={onOpenAll}>
              {t("wallet.viewAll")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
