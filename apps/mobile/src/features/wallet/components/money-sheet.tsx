"use client";
import type * as React from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { SIMULATED_CURRENCIES } from "../model";
import type { BankAccount } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

interface MoneySheetProps {
  t: WalletTranslator;
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description: string;
  submitLabel: string;
  amount: string;
  currency: string;
  bankAccountId: string;
  bankOptions: BankAccount[];
  pending: boolean;
  error: string | null;
  onAmountChange(value: string): void;
  onCurrencyChange(value: string): void;
  onBankAccountChange(bankAccountId: string): void;
  onSubmit(): void;
}

export function MoneySheet({
  t,
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  amount,
  currency,
  bankAccountId,
  bankOptions,
  pending,
  error,
  onAmountChange,
  onCurrencyChange,
  onBankAccountChange,
  onSubmit,
}: MoneySheetProps): React.JSX.Element {
  const { height } = useWindowDimensions();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent accessibilityLabel={title}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>{t("money.errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: Math.max(240, Math.round(height * 0.45)) }}
          contentContainerClassName="gap-3"
        >
          <Text className="text-sm font-medium">{t("money.amountLabel")}</Text>
          <Input
            value={amount}
            onChangeText={onAmountChange}
            accessibilityLabel={t("money.amountLabel")}
            placeholder={t("money.amountPlaceholder")}
            keyboardType="decimal-pad"
            maxLength={24}
          />
          <Text className="text-sm font-medium">{t("money.currencyLabel")}</Text>
          <View className="flex-row flex-wrap gap-2">
            {SIMULATED_CURRENCIES.map((option) => (
              <Button
                key={option}
                size="sm"
                variant={option === currency ? "default" : "outline"}
                accessibilityLabel={`${t("money.currencyLabel")} ${option}`}
                accessibilityState={{ selected: option === currency }}
                onPress={() => onCurrencyChange(option)}
              >
                {option}
              </Button>
            ))}
          </View>
          <Text className="text-sm font-medium">{t("money.bankAccountLabel")}</Text>
          {bankOptions.length === 0 ? (
            <Text className="text-sm text-muted-foreground">{t("money.noBankAccount")}</Text>
          ) : (
            <View className="gap-1">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: bankAccountId === "" }}
                className="min-h-11 justify-center"
                onPress={() => onBankAccountChange("")}
              >
                <Text className={bankAccountId === "" ? "font-semibold" : undefined}>
                  {t("money.defaultBank")}
                </Text>
              </Pressable>
              {bankOptions.map((account) => (
                <Pressable
                  key={account.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: bankAccountId === account.id }}
                  className="min-h-11 justify-center"
                  onPress={() => onBankAccountChange(account.id)}
                >
                  <Text className={bankAccountId === account.id ? "font-semibold" : undefined}>
                    {account.label} ({account.accountNumberMasked})
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
        <DialogFooter>
          <Button variant="outline" onPress={() => onOpenChange(false)}>
            {t("money.cancel")}
          </Button>
          <Button
            disabled={pending || amount.trim().length === 0}
            isLoading={pending}
            onPress={onSubmit}
          >
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
