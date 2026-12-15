"use client";
import type * as React from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import type { BankAccount } from "../queries";
import type { WalletTranslator } from "../use-wallet-translations";

interface BankAccountPickerProps {
  t: WalletTranslator;
  bankAccountId: string;
  bankOptions: BankAccount[];
  onChange(bankAccountId: string): void;
}

/** Optional bank-account choice for a top-up or withdrawal. */
export function BankAccountPicker({
  t,
  bankAccountId,
  bankOptions,
  onChange,
}: BankAccountPickerProps): React.JSX.Element {
  return (
    <View className="gap-1">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: bankAccountId === "" }}
        className="min-h-11 justify-center"
        onPress={() => onChange("")}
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
          onPress={() => onChange(account.id)}
        >
          <Text className={bankAccountId === account.id ? "font-semibold" : undefined}>
            {account.label} ({account.accountNumberMasked})
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
