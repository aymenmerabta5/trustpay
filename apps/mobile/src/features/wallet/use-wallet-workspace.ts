"use client";
import * as React from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useRouter } from "expo-router";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { usePlatformI18n } from "@/lib/i18n";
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
import { useWalletTranslations } from "./use-wallet-translations";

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

export function useWalletWorkspace() {
  const t = useWalletTranslations();
  const { locale } = usePlatformI18n();
  const invalidate = useInvalidateWalletQueries();
  const router = useRouter();
  const summaryQuery = useWalletSummary();
  const bankQuery = useBankAccounts();
  const holdsQuery = useWalletHolds();
  const recentQuery = useHistory({}, 10);
  const [topupOpen, setTopupOpen] = React.useState(false);
  const [withdrawalOpen, setWithdrawalOpen] = React.useState(false);
  const [addBankOpen, setAddBankOpen] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const topupKeyRef = React.useRef(newIdempotencyKey());
  const withdrawalKeyRef = React.useRef(newIdempotencyKey());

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
        setFormError(key ? t(key) : t("errors.generic"));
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

  const topupForm = useForm({
    defaultValues: { amount: "", currency: "USD", bankAccountId: "" } satisfies MoneyFormValues,
    onSubmit: async ({ value }) => submitMoney("topup", value),
  });
  const withdrawalForm = useForm({
    defaultValues: { amount: "", currency: "USD", bankAccountId: "" } satisfies MoneyFormValues,
    onSubmit: async ({ value }) => submitMoney("withdrawal", value),
  });
  const bankForm = useForm({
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

  const topupValues = useStore(topupForm.store, (state) => state.values);
  const withdrawalValues = useStore(withdrawalForm.store, (state) => state.values);
  const bankValues = useStore(bankForm.store, (state) => state.values);
  const bankAccounts = bankQuery.data ?? [];
  const recentEntries = React.useMemo(
    () => recentQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [recentQuery.data],
  );

  return {
    t,
    locale,
    summary: summaryQuery.data,
    bankAccounts,
    holds: holdsQuery.data ?? [],
    recentEntries,
    loading: summaryQuery.isPending || bankQuery.isPending,
    refreshing:
      summaryQuery.isFetching ||
      bankQuery.isFetching ||
      holdsQuery.isFetching ||
      recentQuery.isFetching,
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
    forms: {
      topupValues,
      withdrawalValues,
      bankValues,
      topupBankOptions: bankAccounts.filter((a) => a.currency === topupValues.currency),
      withdrawalBankOptions: bankAccounts.filter((a) => a.currency === withdrawalValues.currency),
      setTopupField: (field: keyof MoneyFormValues, value: string) =>
        topupForm.setFieldValue(field, value),
      setWithdrawalField: (field: keyof MoneyFormValues, value: string) =>
        withdrawalForm.setFieldValue(field, value),
      setBankField: (field: keyof BankFormValues, value: string) =>
        bankForm.setFieldValue(field, value),
      submitTopup: () => void topupForm.handleSubmit(),
      submitWithdrawal: () => void withdrawalForm.handleSubmit(),
      submitBank: () => void bankForm.handleSubmit(),
    },
    removeBankAccount: (bankAccountId: string) => {
      setFormError(null);
      void mutation.run({ kind: "removeBank", bankAccountId });
    },
    openTransaction: (transactionId: string) => router.push(`/transactions/${transactionId}`),
    openAllTransactions: () => router.push("/transactions"),
    refresh: () => {
      mutation.reset();
      setFormError(null);
      void invalidate();
    },
  };
}

export type WalletWorkspaceModel = ReturnType<typeof useWalletWorkspace>;
