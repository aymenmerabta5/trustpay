"use client";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { HistoryEntry } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";
import { HistoryRow } from "./history-row";

interface RecentActivityCardProps {
  entries: HistoryEntry[];
  t: WalletTranslator;
  locale: string;
  onOpen(transactionId: string): void;
  onOpenAll(): void;
}

export function RecentActivityCard({
  entries,
  t,
  locale,
  onOpen,
  onOpenAll,
}: RecentActivityCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("wallet.recentActivity")}</CardTitle>
        <CardDescription>{t("wallet.recentActivityDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("wallet.noActivity")}</Text>
        ) : (
          <>
            {entries.map((entry) => (
              <HistoryRow key={entry.id} entry={entry} t={t} locale={locale} onPress={onOpen} />
            ))}
            <Button variant="outline" onPress={onOpenAll}>
              {t("transactions.loadMore")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
