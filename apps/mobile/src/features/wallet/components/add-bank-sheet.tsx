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
import type { WalletTranslator } from "../use-wallet-translations";
import { CurrencyChips } from "./currency-chips";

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
  const insets = useSafeAreaInsets();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        accessibilityLabel={t("bank.addTitle")}
        className="-mb-4 mt-auto rounded-b-none rounded-t-2xl"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="gap-4"
        >
          <DialogHeader>
            <DialogTitle>{t("bank.addTitle")}</DialogTitle>
            <DialogDescription>{t("bank.addDescription")}</DialogDescription>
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
            <Text className="text-sm font-medium">{t("bank.labelLabel")}</Text>
            <Input
              value={label}
              onChangeText={onLabelChange}
              accessibilityLabel={t("bank.labelLabel")}
              returnKeyType="next"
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
              autoComplete="off"
              textContentType="none"
              returnKeyType="done"
              style={{ writingDirection: "ltr" }}
              maxLength={64}
            />
            <Text className="text-sm font-medium">{t("money.currencyLabel")}</Text>
            <CurrencyChips t={t} value={currency} onChange={onCurrencyChange} disabled={pending} />
          </ScrollView>
          <DialogFooter>
            <Button variant="outline" onPress={() => onOpenChange(false)}>
              {t("money.cancel")}
            </Button>
            <Button disabled={pending} isLoading={pending} onPress={onSubmit}>
              {t("bank.add")}
            </Button>
          </DialogFooter>
        </KeyboardAvoidingView>
      </DialogContent>
    </Dialog>
  );
}
