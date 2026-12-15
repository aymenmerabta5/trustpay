"use client";
import * as React from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useRouter } from "expo-router";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { usePlatformI18n } from "@/lib/i18n";
import { addBankAccount, createTopup, createWithdrawal, removeBankAccount } from "./mutations";
import { newIdempotencyKey, parseWalletAmountMinor, walletErrorKey } from "./model";
import { useInvalidateWalletQueries, useWalletSessionState, walletErrorCode } from "./queries";
import { useWalletData } from "./use-wallet-data";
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

export function useWalletWorkspace() {
  const t = useWalletTranslations();
  const { locale } = usePlatformI18n();
  const invalidate = useInvalidateWalletQueries();
  const router = useRouter();
  const data = useWalletData();
  const session = useWalletSessionState();
  const [topupOpen, setTopupOpen] = React.useState(false);
  const [withdrawalOpen, setWithdrawalOpen] = React.useState(false);
  const [addBankOpen, setAddBankOpen] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const topupKeyRef = React.useRef(newIdempotencyKey());
  const withdrawalKeyRef = React.useRef(newIdempotencyKey());

  const openTopup = React.useCallback((open: boolean) => {
    setFormError(null);
    setTopupOpen(open);
  }, []);
  const openWithdrawal = React.useCallback((open: boolean) => {
    setFormError(null);
    setWithdrawalOpen(open);
  }, []);
  const openAddBank = React.useCallback((open: boolean) => {
    setFormError(null);
    setAddBankOpen(open);
  }, []);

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
        const key = walletErrorKey(walletErrorCode(error));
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
    defaultValues: { amount: "", currency: "DZD", bankAccountId: "" } satisfies MoneyFormValues,
    onSubmit: async ({ value }) => submitMoney("topup", value),
  });
  const withdrawalForm = useForm({
    defaultValues: { amount: "", currency: "DZD", bankAccountId: "" } satisfies MoneyFormValues,
    onSubmit: async ({ value }) => submitMoney("withdrawal", value),
  });
  const bankForm = useForm({
    defaultValues: {
      label: "",
      accountNumberMasked: "",
      currency: "DZD",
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

  return {
    t,
    locale,
    identity: { signedIn: session.signedIn, pending: session.isPending },
    balances: data.balances,
    bank: data.bank,
    holds: data.holds,
    recent: data.recent,
    refreshing: data.refreshing,
    loadError: data.loadError,
    pending: mutation.isPending,
    formError,
    dialogs: {
      topupOpen,
      setTopupOpen: openTopup,
      withdrawalOpen,
      setWithdrawalOpen: openWithdrawal,
      addBankOpen,
      setAddBankOpen: openAddBank,
    },
    forms: {
      topupValues,
      withdrawalValues,
      bankValues,
      topupBankOptions: data.bank.accounts.filter((a) => a.currency === topupValues.currency),
      withdrawalBankOptions: data.bank.accounts.filter(
        (a) => a.currency === withdrawalValues.currency,
      ),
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
