"use client";
import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { BankAccount } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

interface BankAccountsCardProps {
  accounts: BankAccount[];
  pending: boolean;
  loading: boolean;
  error: boolean;
  t: WalletTranslator;
  onAdd(): void;
  onRemove(bankAccountId: string): void;
}

export function BankAccountsCard({
  accounts,
  pending,
  loading,
  error,
  t,
  onAdd,
  onRemove,
}: BankAccountsCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between">
        <View className="min-w-0 flex-1 gap-1">
          <CardTitle>{t("bank.title")}</CardTitle>
          <CardDescription>{t("bank.description")}</CardDescription>
        </View>
        <Button size="sm" variant="outline" onPress={onAdd}>
          {t("bank.add")}
        </Button>
      </CardHeader>
      <CardContent className="gap-3">
        {loading ? (
          <>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </>
        ) : error && accounts.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("wallet.unavailable")}</Text>
        ) : accounts.length === 0 ? (
          <View className="gap-1">
            <Text className="text-sm font-medium">{t("bank.empty")}</Text>
            <Text className="text-sm text-muted-foreground">{t("bank.emptyDescription")}</Text>
          </View>
        ) : (
          accounts.map((account, index) => (
            <View
              key={account.id}
              className={
                index < accounts.length - 1
                  ? "flex-row items-center justify-between gap-2 border-b border-border pb-3"
                  : "flex-row items-center justify-between gap-2"
              }
            >
              <View className="min-w-0 flex-1 flex-col">
                <View className="flex-row items-center gap-2">
                  <Text className="shrink font-medium" numberOfLines={1}>
                    {account.label}
                  </Text>
                  {account.isDefault ? (
                    <Badge variant="secondary">{t("bank.default")}</Badge>
                  ) : null}
                </View>
                <Text
                  className="text-sm text-muted-foreground"
                  numberOfLines={1}
                  style={{ writingDirection: "ltr" }}
                >
                  {account.accountNumberMasked} · {account.currency}
                </Text>
              </View>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                accessibilityLabel={`${t("bank.remove")} ${account.label}`}
                onPress={() => onRemove(account.id)}
              >
                {t("bank.remove")}
              </Button>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
