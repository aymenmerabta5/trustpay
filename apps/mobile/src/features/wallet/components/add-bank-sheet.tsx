"use client";
import type * as React from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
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
import type { WalletTranslator } from "../use-wallet-translations";

interface AddBankSheetProps {
  t: WalletTranslator;
  open: boolean;
  onOpenChange(open: boolean): void;
  label: string;
  accountNumberMasked: string;
  currency: string;
  pending: boolean;
  error: string | null;
  onLabelChange(value: string): void;
  onAccountNumberChange(value: string): void;
  onCurrencyChange(value: string): void;
  onSubmit(): void;
}

export function AddBankSheet({
  t,
  open,
  onOpenChange,
  label,
  accountNumberMasked,
  currency,
  pending,
  error,
  onLabelChange,
  onAccountNumberChange,
  onCurrencyChange,
  onSubmit,
}: AddBankSheetProps): React.JSX.Element {
  const { height } = useWindowDimensions();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent accessibilityLabel={t("bank.addTitle")}>
        <DialogHeader>
          <DialogTitle>{t("bank.addTitle")}</DialogTitle>
          <DialogDescription>{t("bank.addDescription")}</DialogDescription>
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
          <Text className="text-sm font-medium">{t("bank.labelLabel")}</Text>
          <Input
            value={label}
            onChangeText={onLabelChange}
            accessibilityLabel={t("bank.labelLabel")}
            maxLength={120}
          />
          <Text className="text-sm font-medium">{t("bank.accountNumberLabel")}</Text>
          <Input
            value={accountNumberMasked}
            onChangeText={onAccountNumberChange}
            accessibilityLabel={t("bank.accountNumberLabel")}
            placeholder={t("bank.accountNumberPlaceholder")}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={64}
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
        </ScrollView>
        <DialogFooter>
          <Button variant="outline" onPress={() => onOpenChange(false)}>
            {t("money.cancel")}
          </Button>
          <Button disabled={pending} isLoading={pending} onPress={onSubmit}>
            {t("bank.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
