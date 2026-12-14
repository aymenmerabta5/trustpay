import type { WalletPort } from "@repo/services/wallet";
import { createWalletServiceForRequest } from "@repo/services/application";
import { createServiceORPCError } from "../utils/service-error";
import { requireWalletActor, type WalletTransportContext } from "./context";

const walletErrorCodeMap = {
  WALLET_UNAUTHENTICATED: "UNAUTHORIZED",
  WALLET_INVALID_INPUT: "BAD_REQUEST",
  WALLET_INVALID_AMOUNT: "BAD_REQUEST",
  WALLET_NOT_FOUND: "NOT_FOUND",
  WALLET_TRANSACTION_NOT_FOUND: "NOT_FOUND",
  WALLET_BANK_ACCOUNT_NOT_FOUND: "NOT_FOUND",
  WALLET_BANK_ACCOUNT_REQUIRED: "BAD_REQUEST",
  WALLET_BANK_CURRENCY_MISMATCH: "BAD_REQUEST",
  WALLET_INSUFFICIENT_FUNDS: "CONFLICT",
  WALLET_IDEMPOTENCY_CONFLICT: "CONFLICT",
  WALLET_RISK_BLOCKED: "FORBIDDEN",
  WALLET_RISK_CHALLENGE_REQUIRED: "CONFLICT",
  WALLET_RISK_HOLD: "CONFLICT",
  WALLET_CLEARING_NOT_FOUND: "INTERNAL_SERVER_ERROR",
  WALLET_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeWallet<T>(work: (service: WalletPort) => Promise<T>): Promise<T> {
  try {
    return await work(createWalletServiceForRequest());
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: walletErrorCodeMap,
      fallbackMessage: "The wallet operation failed",
    });
  }
}

function iso(date: Date | null): string | null {
  return date ? date.toISOString() : null;
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createWalletActions<TContext extends WalletTransportContext>() {
  return {
    getSummary: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const summary = await service.getSummary(actor);
        return {
          wallets: summary.wallets.map((wallet) => ({
            walletId: wallet.walletId,
            currency: wallet.currency,
            balanceMinor: wallet.balanceMinor,
            heldMinor: wallet.heldMinor,
            availableMinor: wallet.availableMinor,
            status: wallet.status,
          })),
          totalHeldMinorByCurrency: summary.totalHeldMinorByCurrency,
        };
      }),

    listBalances: async ({ context, input }: Call<TContext, { currency?: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const result = await service.listBalances(actor, input);
        return {
          items: result.items.map((wallet) => ({
            walletId: wallet.walletId,
            currency: wallet.currency,
            balanceMinor: wallet.balanceMinor,
            heldMinor: wallet.heldMinor,
            availableMinor: wallet.availableMinor,
            status: wallet.status,
          })),
        };
      }),

    listHolds: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string; currency?: string; status?: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const page = await service.listHolds(actor, input);
        return {
          items: page.items.map((hold) => ({
            id: hold.id,
            walletId: hold.walletId,
            currency: hold.currency,
            amountMinor: hold.amountMinor,
            status: hold.status,
            reason: hold.reason,
            expiresAt: iso(hold.expiresAt),
            releasedAt: iso(hold.releasedAt),
            capturedAt: iso(hold.capturedAt),
            createdAt: hold.createdAt.toISOString(),
            updatedAt: hold.updatedAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      }),

    listBankAccounts: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const page = await service.listBankAccounts(actor, input);
        return {
          items: page.items.map((account) => ({
            id: account.id,
            label: account.label,
            accountNumberMasked: account.accountNumberMasked,
            currency: account.currency,
            status: account.status,
            isDefault: account.isDefault,
            createdAt: account.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      }),

    addBankAccount: async ({
      context,
      input,
    }: Call<
      TContext,
      { label: string; accountNumberMasked: string; currency: string; isDefault?: boolean }
    >) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const account = await service.addBankAccount(actor, input);
        return {
          id: account.id,
          label: account.label,
          accountNumberMasked: account.accountNumberMasked,
          currency: account.currency,
          status: account.status,
          isDefault: account.isDefault,
          createdAt: account.createdAt.toISOString(),
        };
      }),

    removeBankAccount: async ({ context, input }: Call<TContext, { bankAccountId: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        return await service.removeBankAccount(actor, input);
      }),

    createTopup: async ({
      context,
      input,
    }: Call<
      TContext,
      { amountMinor: number; currency: string; bankAccountId?: string; idempotencyKey: string }
    >) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const topup = await service.createTopup(actor, input);
        return {
          id: topup.id,
          walletId: topup.walletId,
          bankAccountId: topup.bankAccountId,
          currency: topup.currency,
          amountMinor: topup.amountMinor,
          feeMinor: topup.feeMinor,
          status: topup.status,
          idempotencyKey: topup.idempotencyKey,
          ledgerTransactionId: topup.ledgerTransactionId,
          createdAt: topup.createdAt.toISOString(),
          completedAt: iso(topup.completedAt),
        };
      }),

    listTopups: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string; currency?: string; status?: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const page = await service.listTopups(actor, input);
        return {
          items: page.items.map((topup) => ({
            id: topup.id,
            walletId: topup.walletId,
            bankAccountId: topup.bankAccountId,
            currency: topup.currency,
            amountMinor: topup.amountMinor,
            feeMinor: topup.feeMinor,
            status: topup.status,
            idempotencyKey: topup.idempotencyKey,
            ledgerTransactionId: topup.ledgerTransactionId,
            createdAt: topup.createdAt.toISOString(),
            completedAt: iso(topup.completedAt),
          })),
          nextCursor: page.nextCursor,
        };
      }),

    getTopup: async ({ context, input }: Call<TContext, { topupId: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const topup = await service.getTopup(actor, input);
        return {
          id: topup.id,
          walletId: topup.walletId,
          bankAccountId: topup.bankAccountId,
          currency: topup.currency,
          amountMinor: topup.amountMinor,
          feeMinor: topup.feeMinor,
          status: topup.status,
          idempotencyKey: topup.idempotencyKey,
          ledgerTransactionId: topup.ledgerTransactionId,
          createdAt: topup.createdAt.toISOString(),
          completedAt: iso(topup.completedAt),
        };
      }),

    createWithdrawal: async ({
      context,
      input,
    }: Call<
      TContext,
      { amountMinor: number; currency: string; bankAccountId?: string; idempotencyKey: string }
    >) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const withdrawal = await service.createWithdrawal(actor, input);
        return {
          id: withdrawal.id,
          walletId: withdrawal.walletId,
          bankAccountId: withdrawal.bankAccountId,
          currency: withdrawal.currency,
          amountMinor: withdrawal.amountMinor,
          feeMinor: withdrawal.feeMinor,
          netMinor: withdrawal.netMinor,
          status: withdrawal.status,
          idempotencyKey: withdrawal.idempotencyKey,
          ledgerTransactionId: withdrawal.ledgerTransactionId,
          createdAt: withdrawal.createdAt.toISOString(),
          completedAt: iso(withdrawal.completedAt),
        };
      }),

    listWithdrawals: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string; currency?: string; status?: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const page = await service.listWithdrawals(actor, input);
        return {
          items: page.items.map((withdrawal) => ({
            id: withdrawal.id,
            walletId: withdrawal.walletId,
            bankAccountId: withdrawal.bankAccountId,
            currency: withdrawal.currency,
            amountMinor: withdrawal.amountMinor,
            feeMinor: withdrawal.feeMinor,
            netMinor: withdrawal.netMinor,
            status: withdrawal.status,
            idempotencyKey: withdrawal.idempotencyKey,
            ledgerTransactionId: withdrawal.ledgerTransactionId,
            createdAt: withdrawal.createdAt.toISOString(),
            completedAt: iso(withdrawal.completedAt),
          })),
          nextCursor: page.nextCursor,
        };
      }),

    getWithdrawal: async ({ context, input }: Call<TContext, { withdrawalId: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const withdrawal = await service.getWithdrawal(actor, input);
        return {
          id: withdrawal.id,
          walletId: withdrawal.walletId,
          bankAccountId: withdrawal.bankAccountId,
          currency: withdrawal.currency,
          amountMinor: withdrawal.amountMinor,
          feeMinor: withdrawal.feeMinor,
          netMinor: withdrawal.netMinor,
          status: withdrawal.status,
          idempotencyKey: withdrawal.idempotencyKey,
          ledgerTransactionId: withdrawal.ledgerTransactionId,
          createdAt: withdrawal.createdAt.toISOString(),
          completedAt: iso(withdrawal.completedAt),
        };
      }),

    listHistory: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        walletId?: string;
        currency?: string;
        kind?: string;
        status?: string;
        from?: string;
        to?: string;
      }
    >) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const page = await service.listHistory(actor, input);
        return {
          items: page.items.map((entry) => ({
            id: entry.id,
            transactionId: entry.transactionId,
            walletId: entry.walletId,
            // DTO `kind` is the ledger transaction kind (topup/withdrawal/...).
            kind: entry.transactionKind,
            currency: entry.currency,
            amountMinor: entry.amountMinor,
            balanceAfterMinor: entry.balanceAfterMinor,
            createdAt: entry.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      }),

    getTransaction: async ({ context, input }: Call<TContext, { transactionId: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        const detail = await service.getTransaction(actor, input);
        return {
          transactionId: detail.transactionId,
          kind: detail.kind,
          currency: detail.currency,
          createdAt: detail.createdAt.toISOString(),
          referenceType: detail.referenceType,
          referenceId: detail.referenceId,
          actorUserId: detail.actorUserId,
          ownAmountMinor: detail.ownAmountMinor,
          entries: detail.entries.map((entry) => ({
            id: entry.id,
            walletId: entry.walletId,
            currency: entry.currency,
            amountMinor: entry.amountMinor,
            entryKind: entry.entryKind,
            balanceAfterMinor: entry.balanceAfterMinor,
            isOwn: entry.isOwn,
          })),
        };
      }),

    getActivity: async ({ context, input }: Call<TContext, { days?: number; currency?: string }>) =>
      await invokeWallet(async (service) => {
        const actor = requireWalletActor(context);
        return await service.getActivity(actor, input);
      }),
  };
}
