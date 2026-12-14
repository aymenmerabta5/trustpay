"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { useAppForm, useStore } from "@/components/ui/form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { addBankAccount, createTopup, createWithdrawal, removeBankAccount } from "./mutations";
import { newIdempotencyKey, parseWalletAmountMinor } from "./model";
import {
  useBankAccounts,
  useHistory,
  useInvalidateWalletQueries,
  useWalletHolds,
  useWalletSummary,
  walletErrorCode,
} from "./queries";

type MoneyFormValues = { amount: string; currency: string; bankAccountId: string };
type BankFormValues = { label: string; accountNumberMasked: string; currency: string };

type WalletAction =
  | {
      kind: "topup";
      amountMinor: number;
      currency: string;
      bankAccountId?: string;
      idempotencyKey: string;
    }
  | {
      kind: "withdrawal";
      amountMinor: number;
      currency: string;
      bankAccountId?: string;
      idempotencyKey: string;
    }
  | { kind: "addBank"; label: string; accountNumberMasked: string; currency: string }
  | { kind: "removeBank"; bankAccountId: string };

const ERROR_KEYS: Record<string, string> = {
  WALLET_INSUFFICIENT_FUNDS: "errors.insufficientFunds",
  WALLET_BANK_ACCOUNT_REQUIRED: "errors.bankAccountRequired",
  WALLET_BANK_ACCOUNT_NOT_FOUND: "errors.bankAccountNotFound",
  WALLET_BANK_CURRENCY_MISMATCH: "errors.bankCurrencyMismatch",
  WALLET_RISK_BLOCKED: "errors.riskBlocked",
  WALLET_RISK_CHALLENGE_REQUIRED: "errors.riskBlocked",
  WALLET_RISK_HOLD: "errors.riskBlocked",
  WALLET_UNAUTHENTICATED: "errors.unauthorized",
  WALLET_IDEMPOTENCY_CONFLICT: "errors.conflict",
};

export function useWalletPage() {
  const t = useTranslations("wallet");
  const invalidate = useInvalidateWalletQueries();
  const summaryQuery = useWalletSummary();
  const bankQuery = useBankAccounts();
  const holdsQuery = useWalletHolds();
  const recentQuery = useHistory({}, 10);

  const [topupOpen, setTopupOpen] = React.useState(false);
  const [withdrawalOpen, setWithdrawalOpen] = React.useState(false);
  const [addBankOpen, setAddBankOpen] = React.useState(false);
  const topupKeyRef = React.useRef(newIdempotencyKey());
  const withdrawalKeyRef = React.useRef(newIdempotencyKey());
  const [formError, setFormError] = React.useState<string | null>(null);

  const mutation = useAuthOwnedMutation(
    async (action: WalletAction) => {
      switch (action.kind) {
        case "topup":
          return await createTopup(action);
        case "withdrawal":
          return await createWithdrawal(action);
        case "addBank":
          return await addBankAccount(action);
        case "removeBank":
          return await removeBankAccount(action.bankAccountId);
      }
    },
    {
      onSuccess: async (_result, action, isCurrent) => {
        await invalidate();
        if (!isCurrent()) return;
        setFormError(null);
        if (action.kind === "topup") {
          topupKeyRef.current = newIdempotencyKey();
          topupForm.reset();
          setTopupOpen(false);
        } else if (action.kind === "withdrawal") {
          withdrawalKeyRef.current = newIdempotencyKey();
          withdrawalForm.reset();
          setWithdrawalOpen(false);
        } else if (action.kind === "addBank") {
          bankForm.reset();
          setAddBankOpen(false);
        }
      },
      onError: (error) => {
        const key = ERROR_KEYS[walletErrorCode(error)];
        setFormError(key ? t(key as never) : t("errors.generic"));
      },
    },
  );

  function submitMoney(kind: "topup" | "withdrawal", values: MoneyFormValues) {
    const amountMinor = parseWalletAmountMinor(values.amount, values.currency);
    if (amountMinor === null) {
      setFormError(t("errors.invalidAmount"));
      return;
    }
    void mutation.run({
      kind,
      amountMinor,
      currency: values.currency,
      bankAccountId: values.bankAccountId || undefined,
      idempotencyKey: kind === "topup" ? topupKeyRef.current : withdrawalKeyRef.current,
    });
  }

  const topupForm = useAppForm({
    defaultValues: { amount: "", currency: "USD", bankAccountId: "" } satisfies MoneyFormValues,
    onSubmit: async ({ value }) => submitMoney("topup", value),
  });
  const withdrawalForm = useAppForm({
    defaultValues: { amount: "", currency: "USD", bankAccountId: "" } satisfies MoneyFormValues,
    onSubmit: async ({ value }) => submitMoney("withdrawal", value),
  });
  const bankForm = useAppForm({
    defaultValues: {
      label: "",
      accountNumberMasked: "",
      currency: "USD",
    } satisfies BankFormValues,
    onSubmit: async ({ value }) => {
      if (!value.label.trim() || value.accountNumberMasked.trim().length < 4) {
        setFormError(t("errors.invalidBankAccount"));
        return;
      }
      void mutation.run({
        kind: "addBank",
        label: value.label.trim(),
        accountNumberMasked: value.accountNumberMasked.trim(),
        currency: value.currency,
      });
    },
  });

  const topupCurrency = useStore(topupForm.store, (state) => state.values.currency);
  const withdrawalCurrency = useStore(withdrawalForm.store, (state) => state.values.currency);
  const bankAccounts = bankQuery.data ?? [];
  const recentEntries = React.useMemo(
    () => recentQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [recentQuery.data],
  );

  return {
    summary: summaryQuery.data,
    bankAccounts,
    holds: holdsQuery.data ?? [],
    recentEntries,
    loading: summaryQuery.isPending || bankQuery.isPending,
    refreshing: summaryQuery.isFetching || bankQuery.isFetching,
    loadError: Boolean(summaryQuery.error || bankQuery.error),
    formError,
    pending: mutation.isPending,
    dialogs: {
      topupOpen,
      setTopupOpen,
      withdrawalOpen,
      setWithdrawalOpen,
      addBankOpen,
      setAddBankOpen,
    },
    forms: { topupForm, withdrawalForm, bankForm },
    money: {
      topupBankOptions: bankAccounts.filter((a) => a.currency === topupCurrency),
      withdrawalBankOptions: bankAccounts.filter((a) => a.currency === withdrawalCurrency),
    },
    removeBankAccount: (bankAccountId: string) => {
      setFormError(null);
      void mutation.run({ kind: "removeBank", bankAccountId });
    },
    refresh: () => {
      mutation.reset();
      setFormError(null);
      void invalidate();
    },
  };
}

export type WalletPageModel = ReturnType<typeof useWalletPage>;
