"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { WalletPageModel } from "../use-wallet-page";
import { AddBankAccountDialog } from "./add-bank-account-dialog";
import { BalanceCard } from "./balance-card";
import { BankAccountsCard } from "./bank-accounts-card";
import { HoldsCard } from "./holds-card";
import { HistoryRow } from "./history-row";
import { WalletMoneyDialog } from "./wallet-money-dialog";

export function WalletWorkspace(model: WalletPageModel): React.JSX.Element {
  const t = useTranslations("wallet");
  const tTopup = useTranslations("topup");
  const tWithdraw = useTranslations("withdraw");
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">{t("description")}</p>
      </header>

      {model.loadError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("unavailable")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{t("unavailableDescription")}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={model.refreshing}
              onClick={model.refresh}
            >
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => model.dialogs.setTopupOpen(true)}>
          {t("topup")}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => model.dialogs.setWithdrawalOpen(true)}
        >
          {t("withdraw")}
        </Button>
      </div>

      <section aria-label={t("balances")} aria-busy={model.loading}>
        {model.loading && !model.summary ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : model.summary && model.summary.wallets.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-3">
            {model.summary.wallets.map((balance) => (
              <BalanceCard key={balance.walletId} balance={balance} />
            ))}
          </div>
        ) : model.loadError ? null : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("noWallets")}</EmptyTitle>
              <EmptyDescription>{t("noWalletsDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <BankAccountsCard
          accounts={model.bankAccounts}
          pending={model.pending}
          onAdd={() => model.dialogs.setAddBankOpen(true)}
          onRemove={model.removeBankAccount}
        />
        <HoldsCard holds={model.holds} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t("recentActivity")}</CardTitle>
          <CardDescription>{t("recentActivityDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          {model.recentEntries.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("noActivity")}</EmptyTitle>
                <EmptyDescription>{t("noActivityDescription")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul>
              {model.recentEntries.map((entry) => (
                <HistoryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <WalletMoneyDialog
        open={model.dialogs.topupOpen}
        onOpenChange={model.dialogs.setTopupOpen}
        title={tTopup("title")}
        description={tTopup("description")}
        submitLabel={tTopup("submit")}
        form={model.forms.topupForm}
        bankOptions={model.money.topupBankOptions}
        pending={model.pending}
        error={model.dialogs.topupOpen ? model.formError : null}
      />
      <WalletMoneyDialog
        open={model.dialogs.withdrawalOpen}
        onOpenChange={model.dialogs.setWithdrawalOpen}
        title={tWithdraw("title")}
        description={tWithdraw("description")}
        submitLabel={tWithdraw("submit")}
        form={model.forms.withdrawalForm}
        bankOptions={model.money.withdrawalBankOptions}
        pending={model.pending}
        error={model.dialogs.withdrawalOpen ? model.formError : null}
      />
      <AddBankAccountDialog
        open={model.dialogs.addBankOpen}
        onOpenChange={model.dialogs.setAddBankOpen}
        form={model.forms.bankForm}
        error={model.dialogs.addBankOpen ? model.formError : null}
      />
    </main>
  );
}
