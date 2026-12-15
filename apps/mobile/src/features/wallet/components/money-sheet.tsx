"use client";
import type * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import type { BankAccount } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";
import { BankAccountPicker } from "./bank-account-picker";
import { CurrencyChips } from "./currency-chips";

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
  const insets = useSafeAreaInsets();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        accessibilityLabel={title}
        className="-mb-4 mt-auto rounded-b-none rounded-t-2xl"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="gap-4"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {error ? (
            <Alert variant="destructive" accessibilityRole="alert">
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
              returnKeyType="done"
              onSubmitEditing={onSubmit}
              maxLength={24}
            />
            <Text className="text-sm font-medium">{t("money.currencyLabel")}</Text>
            <CurrencyChips t={t} value={currency} onChange={onCurrencyChange} disabled={pending} />
            <Text className="text-sm font-medium">{t("money.bankAccountLabel")}</Text>
            {bankOptions.length === 0 ? (
              <Text className="text-sm text-muted-foreground">{t("money.noBankAccount")}</Text>
            ) : (
              <BankAccountPicker
                t={t}
                bankAccountId={bankAccountId}
                bankOptions={bankOptions}
                onChange={onBankAccountChange}
              />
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
        </KeyboardAvoidingView>
      </DialogContent>
    </Dialog>
  );
}
