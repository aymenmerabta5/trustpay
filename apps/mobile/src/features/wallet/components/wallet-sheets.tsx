"use client";
import type * as React from "react";
import type { WalletWorkspaceModel } from "../use-wallet-workspace";
import { AddBankSheet } from "./add-bank-sheet";
import { MoneySheet } from "./money-sheet";

/** The wallet write surfaces: top-up, withdrawal and add-bank sheets. */
export function WalletSheets({ model }: { model: WalletWorkspaceModel }): React.JSX.Element {
  const t = model.t;
  return (
    <>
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
    </>
  );
}
