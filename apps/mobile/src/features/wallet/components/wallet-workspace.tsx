"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { WalletWorkspaceModel } from "../use-wallet-workspace";
import { AddBankSheet } from "./add-bank-sheet";
import { BalanceList } from "./balance-list";
import { BankAccountsCard } from "./bank-accounts-card";
import { HoldsCard } from "./holds-card";
import { MoneySheet } from "./money-sheet";
import { RecentActivityCard } from "./recent-activity-card";

export function WalletWorkspace(model: WalletWorkspaceModel): React.JSX.Element {
  const t = model.t;
  const locale = model.locale;

  return (
    <ScrollView
      className="flex-1 bg-background"
      refreshControl={
        <RefreshControl refreshing={model.refreshing && !model.loading} onRefresh={model.refresh} />
      }
    >
      <View className="gap-4 p-5">
        <Text accessibilityRole="header" className="text-2xl font-bold">
          {t("wallet.title")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("wallet.description")}</Text>

        {model.loadError ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("wallet.unavailable")}</CardTitle>
              <CardDescription>{t("wallet.unavailableDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" disabled={model.refreshing} onPress={model.refresh}>
                {t("wallet.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <View className="flex-row gap-2">
          <Button onPress={() => model.dialogs.setTopupOpen(true)}>{t("wallet.topup")}</Button>
          <Button variant="outline" onPress={() => model.dialogs.setWithdrawalOpen(true)}>
            {t("wallet.withdraw")}
          </Button>
        </View>

        <BalanceList
          wallets={model.summary?.wallets ?? []}
          loading={model.loading && !model.summary}
          loadError={model.loadError}
          t={t}
          locale={locale}
        />

        <BankAccountsCard
          t={t}
          accounts={model.bankAccounts}
          pending={model.pending}
          onAdd={() => model.dialogs.setAddBankOpen(true)}
          onRemove={model.removeBankAccount}
        />
        <HoldsCard holds={model.holds} t={t} locale={locale} />
        <RecentActivityCard
          t={t}
          locale={locale}
          entries={model.recentEntries}
          onOpen={model.openTransaction}
          onOpenAll={model.openAllTransactions}
        />
      </View>

      <MoneySheet
        t={t}
        open={model.dialogs.topupOpen}
        onOpenChange={model.dialogs.setTopupOpen}
        title={t("topup.title")}
        description={t("topup.description")}
        submitLabel={t("topup.submit")}
        amount={model.forms.topupValues.amount}
        currency={model.forms.topupValues.currency}
        bankAccountId={model.forms.topupValues.bankAccountId}
        bankOptions={model.forms.topupBankOptions}
        pending={model.pending}
        error={model.dialogs.topupOpen ? model.formError : null}
        onAmountChange={(value) => model.forms.setTopupField("amount", value)}
        onCurrencyChange={(value) => {
          model.forms.setTopupField("currency", value);
          model.forms.setTopupField("bankAccountId", "");
        }}
        onBankAccountChange={(value) => model.forms.setTopupField("bankAccountId", value)}
        onSubmit={model.forms.submitTopup}
      />
      <MoneySheet
        t={t}
        open={model.dialogs.withdrawalOpen}
        onOpenChange={model.dialogs.setWithdrawalOpen}
        title={t("withdraw.title")}
        description={t("withdraw.description")}
        submitLabel={t("withdraw.submit")}
        amount={model.forms.withdrawalValues.amount}
        currency={model.forms.withdrawalValues.currency}
        bankAccountId={model.forms.withdrawalValues.bankAccountId}
        bankOptions={model.forms.withdrawalBankOptions}
        pending={model.pending}
        error={model.dialogs.withdrawalOpen ? model.formError : null}
        onAmountChange={(value) => model.forms.setWithdrawalField("amount", value)}
        onCurrencyChange={(value) => {
          model.forms.setWithdrawalField("currency", value);
          model.forms.setWithdrawalField("bankAccountId", "");
        }}
        onBankAccountChange={(value) => model.forms.setWithdrawalField("bankAccountId", value)}
        onSubmit={model.forms.submitWithdrawal}
      />
      <AddBankSheet
        t={t}
        open={model.dialogs.addBankOpen}
        onOpenChange={model.dialogs.setAddBankOpen}
        label={model.forms.bankValues.label}
        accountNumberMasked={model.forms.bankValues.accountNumberMasked}
        currency={model.forms.bankValues.currency}
        pending={model.pending}
        error={model.dialogs.addBankOpen ? model.formError : null}
        onLabelChange={(value) => model.forms.setBankField("label", value)}
        onAccountNumberChange={(value) => model.forms.setBankField("accountNumberMasked", value)}
        onCurrencyChange={(value) => model.forms.setBankField("currency", value)}
        onSubmit={model.forms.submitBank}
      />
    </ScrollView>
  );
}
