"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { WalletWorkspaceModel } from "../use-wallet-workspace";
import { BalanceList } from "./balance-list";
import { BankAccountsCard } from "./bank-accounts-card";
import { HoldsCard } from "./holds-card";
import { RecentActivityCard } from "./recent-activity-card";
import { SignInRequired } from "./sign-in-required";
import { WalletSheets } from "./wallet-sheets";

export function WalletWorkspace(model: WalletWorkspaceModel): React.JSX.Element {
  const t = model.t;

  if (model.identity.pending) {
    return (
      <View className="flex-1 gap-4 bg-background p-5">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </View>
    );
  }
  if (!model.identity.signedIn) return <SignInRequired t={t} />;

  const sheetOpen =
    model.dialogs.topupOpen || model.dialogs.withdrawalOpen || model.dialogs.addBankOpen;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={model.refreshing && !(model.balances.loading || model.bank.loading)}
          onRefresh={model.refresh}
        />
      }
    >
      <View className="gap-4 p-5 pb-10">
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {t("wallet.title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("wallet.description")}</Text>
        </View>

        {model.loadError ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertTitle>{t("wallet.unavailable")}</AlertTitle>
            <AlertDescription>{t("wallet.unavailableDescription")}</AlertDescription>
            <Button
              className="mt-3 self-start"
              size="sm"
              variant="outline"
              disabled={model.refreshing}
              onPress={model.refresh}
            >
              {t("wallet.retry")}
            </Button>
          </Alert>
        ) : null}

        {model.formError && !sheetOpen ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertTitle>{t("money.errorTitle")}</AlertTitle>
            <AlertDescription>{model.formError}</AlertDescription>
          </Alert>
        ) : null}

        <View className="flex-row flex-wrap gap-2">
          <Button onPress={() => model.dialogs.setTopupOpen(true)}>{t("wallet.topup")}</Button>
          <Button variant="outline" onPress={() => model.dialogs.setWithdrawalOpen(true)}>
            {t("wallet.withdraw")}
          </Button>
        </View>

        <BalanceList
          wallets={model.balances.summary?.wallets ?? []}
          loading={model.balances.loading && !model.balances.summary}
          loadError={model.loadError}
          t={t}
          locale={model.locale}
        />

        <BankAccountsCard
          t={t}
          accounts={model.bank.accounts}
          pending={model.pending}
          loading={model.bank.loading}
          error={model.bank.error}
          onAdd={() => model.dialogs.setAddBankOpen(true)}
          onRemove={model.removeBankAccount}
        />
        <HoldsCard
          holds={model.holds.items}
          t={t}
          locale={model.locale}
          loading={model.holds.loading}
          error={model.holds.error}
        />
        <RecentActivityCard
          t={t}
          locale={model.locale}
          entries={model.recent.entries}
          loading={model.recent.loading}
          error={model.recent.error}
          onRetry={model.refresh}
          onOpen={model.openTransaction}
          onOpenAll={model.openAllTransactions}
        />
      </View>

      <WalletSheets model={model} />
    </ScrollView>
  );
}
