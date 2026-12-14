"use client";
import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { BankAccount } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

interface BankAccountsCardProps {
  accounts: BankAccount[];
  pending: boolean;
  t: WalletTranslator;
  onAdd(): void;
  onRemove(bankAccountId: string): void;
}

export function BankAccountsCard({
  accounts,
  pending,
  t,
  onAdd,
  onRemove,
}: BankAccountsCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between">
        <View className="flex-col gap-1">
          <CardTitle>{t("bank.title")}</CardTitle>
          <CardDescription>{t("bank.description")}</CardDescription>
        </View>
        <Button size="sm" variant="outline" onPress={onAdd}>
          {t("bank.add")}
        </Button>
      </CardHeader>
      <CardContent className="gap-2">
        {accounts.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("bank.empty")}</Text>
        ) : (
          accounts.map((account) => (
            <View key={account.id} className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-col">
                <Text className="font-medium">
                  {account.label}
                  {account.isDefault ? ` · ${t("bank.default")}` : ""}
                </Text>
                <Text className="text-sm text-muted-foreground">
                  {account.accountNumberMasked} · {account.currency}
                </Text>
              </View>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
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
