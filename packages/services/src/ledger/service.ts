import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  auditLogs,
  db as defaultDb,
  ledgerEntries,
  ledgerTransactions,
  walletHolds,
  wallets,
} from "@repo/database";
import type {
  LedgerEntryInput,
  PostTransactionInput,
  PostedLedgerEntry,
  PostedTransaction,
  WalletBalance,
  WalletHold,
} from "./contracts";
import { LedgerError, isLedgerError } from "./errors";
import { computeWalletDeltas, normalizeCurrency, validateBalancedEntries } from "./pure";
import type { AuditPort, LedgerPort } from "./ports";

export { computeWalletDeltas, validateBalancedEntries } from "./pure";

type Database = typeof defaultDb;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface LedgerServiceDependencies {
  database?: Database;
  now?: () => Date;
}

function assertPositiveIntegerMinor(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new LedgerError(
      "LEDGER_INVALID_AMOUNT",
      "Amount must be a positive integer number of minor units",
    );
  }
}

function toBalance(row: typeof wallets.$inferSelect): WalletBalance {
  return {
    walletId: row.id,
    ownerUserId: row.ownerUserId,
    kind: row.kind,
    systemKind: row.systemKind,
    currency: row.currency,
    balanceMinor: row.balanceMinor,
    heldMinor: row.heldMinor,
    availableMinor: row.balanceMinor - row.heldMinor,
    status: row.status,
  };
}

function toHold(row: typeof walletHolds.$inferSelect): WalletHold {
  return { ...row };
}

function toPostedEntry(row: typeof ledgerEntries.$inferSelect): PostedLedgerEntry {
  return { ...row };
}

async function fetchPosted(
  tx: Tx,
  transactionId: string,
  idempotencyKey: string,
): Promise<PostedTransaction> {
  const [row] = await tx
    .select()
    .from(ledgerTransactions)
    .where(eq(ledgerTransactions.id, transactionId))
    .limit(1);
  if (!row) {
    throw new LedgerError("LEDGER_PERSISTENCE_FAILED", "Posted transaction vanished");
  }
  const entries = await tx
    .select()
    .from(ledgerEntries)
    .where(eq(ledgerEntries.transactionId, transactionId))
    .orderBy(asc(ledgerEntries.sequence));
  return {
    id: row.id,
    kind: row.kind,
    currency: row.currency,
    idempotencyKey: row.idempotencyKey || idempotencyKey,
    replayed: true,
    createdAt: row.createdAt,
    entries: entries.map(toPostedEntry),
  };
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isLedgerError(error)) throw error;
    throw new LedgerError(
      "LEDGER_PERSISTENCE_FAILED",
      "The ledger operation could not be committed",
      { cause: error },
    );
  }
}

export function createLedgerService(deps: LedgerServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());

  async function postInTx(
    tx: Tx,
    input: PostTransactionInput & { entries: LedgerEntryInput[] },
  ): Promise<PostedTransaction> {
    const idempotencyKey = input.idempotencyKey.trim();
    if (!idempotencyKey) {
      throw new LedgerError("LEDGER_IDEMPOTENCY_KEY_REQUIRED", "idempotencyKey is required");
    }
    const [existing] = await tx
      .select()
      .from(ledgerTransactions)
      .where(eq(ledgerTransactions.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing) return fetchPosted(tx, existing.id, idempotencyKey);

    const walletIds = [...new Set(input.entries.map((entry) => entry.walletId))].sort();
    const rows = await tx
      .select()
      .from(wallets)
      .where(inArray(wallets.id, walletIds))
      .orderBy(asc(wallets.id))
      .for("update");
    if (rows.length !== walletIds.length) {
      throw new LedgerError("LEDGER_WALLET_NOT_FOUND", "A wallet in the posting was not found");
    }
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const entry of input.entries) {
      const wallet = byId.get(entry.walletId);
      if (!wallet) {
        throw new LedgerError("LEDGER_WALLET_NOT_FOUND", "A wallet in the posting was not found");
      }
      if (wallet.currency !== entry.currency) {
        throw new LedgerError(
          "LEDGER_WALLET_CURRENCY_MISMATCH",
          `Wallet ${wallet.id} currency ${wallet.currency} != entry currency ${entry.currency}`,
        );
      }
      if (wallet.status !== "active") {
        throw new LedgerError("LEDGER_WALLET_INACTIVE", `Wallet ${wallet.id} is not active`);
      }
    }

    const deltas = computeWalletDeltas(input.entries);
    for (const [walletId, delta] of deltas) {
      const wallet = byId.get(walletId)!;
      if (wallet.kind === "user" && !input.allowNegativeUserWallets) {
        const availableAfter = wallet.balanceMinor + delta - wallet.heldMinor;
        if (availableAfter < 0) {
          throw new LedgerError(
            "LEDGER_INSUFFICIENT_FUNDS",
            `Wallet ${walletId} has insufficient available balance`,
          );
        }
      }
    }

    const [inserted] = await tx
      .insert(ledgerTransactions)
      .values({
        kind: input.kind.trim(),
        currency: normalizeCurrency(input.currency),
        idempotencyKey,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        actorUserId: input.actorUserId ?? null,
        meta: input.meta ?? {},
      })
      .onConflictDoNothing({ target: ledgerTransactions.idempotencyKey })
      .returning();
    if (!inserted) {
      const [raced] = await tx
        .select()
        .from(ledgerTransactions)
        .where(eq(ledgerTransactions.idempotencyKey, idempotencyKey))
        .limit(1);
      if (!raced) {
        throw new LedgerError(
          "LEDGER_PERSISTENCE_FAILED",
          "Idempotency race could not be resolved",
        );
      }
      return fetchPosted(tx, raced.id, idempotencyKey);
    }

    const running = new Map(rows.map((row) => [row.id, row.balanceMinor]));
    const postedEntries: PostedLedgerEntry[] = [];
    for (const [index, entry] of input.entries.entries()) {
      const balanceAfter = (running.get(entry.walletId) ?? 0) + entry.amountMinor;
      running.set(entry.walletId, balanceAfter);
      const [row] = await tx
        .insert(ledgerEntries)
        .values({
          transactionId: inserted.id,
          walletId: entry.walletId,
          currency: entry.currency,
          amountMinor: entry.amountMinor,
          kind: entry.kind ?? (entry.amountMinor >= 0 ? "credit" : "debit"),
          sequence: index,
          balanceAfterMinor: balanceAfter,
        })
        .returning();
      postedEntries.push(toPostedEntry(row!));
    }

    const at = now();
    for (const [walletId, balance] of running) {
      await tx
        .update(wallets)
        .set({ balanceMinor: balance, updatedAt: at })
        .where(eq(wallets.id, walletId));
    }

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId ?? null,
      action: "ledger.posted",
      entityType: "ledger_transaction",
      entityId: inserted.id,
      currency: inserted.currency,
      amountMinor: null,
      meta: {
        kind: inserted.kind,
        idempotencyKey,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
      },
    });

    return {
      id: inserted.id,
      kind: inserted.kind,
      currency: inserted.currency,
      idempotencyKey,
      replayed: false,
      createdAt: inserted.createdAt,
      entries: postedEntries,
    };
  }

  const service: LedgerPort &
    AuditPort & {
      captureHold(input: {
        holdId: string;
        destinationWalletId: string;
        idempotencyKey: string;
        actorUserId?: string | null;
      }): Promise<WalletHold>;
      getBalanceByOwnerCurrency(
        userId: string,
        currency: string,
        kind?: string,
      ): Promise<WalletBalance | null>;
    } = {
    async postTransaction(input) {
      const entries = validateBalancedEntries(input.entries);
      const currency = normalizeCurrency(input.currency);
      for (const entry of entries) {
        if (entry.currency !== currency) {
          throw new LedgerError(
            "LEDGER_WALLET_CURRENCY_MISMATCH",
            "Posting currency does not match entry currency",
          );
        }
      }
      return await persist(() =>
        database.transaction(async (tx) => await postInTx(tx, { ...input, entries })),
      );
    },

    async getBalance(walletId) {
      return await persist(async () => {
        const [row] = await database
          .select()
          .from(wallets)
          .where(eq(wallets.id, walletId))
          .limit(1);
        if (!row) {
          throw new LedgerError("LEDGER_WALLET_NOT_FOUND", "Wallet was not found");
        }
        return toBalance(row);
      });
    },

    async getBalanceByOwnerCurrency(userId, currency, kind = "user") {
      return await persist(async () => {
        const [row] = await database
          .select()
          .from(wallets)
          .where(
            and(
              eq(wallets.ownerUserId, userId),
              eq(wallets.currency, normalizeCurrency(currency)),
              eq(wallets.kind, kind),
            ),
          )
          .limit(1);
        return row ? toBalance(row) : null;
      });
    },

    async createHold(input) {
      assertPositiveIntegerMinor(input.amountMinor);
      const currency = normalizeCurrency(input.currency);
      return await persist(() =>
        database.transaction(async (tx) => {
          if (input.idempotencyKey) {
            const [existing] = await tx
              .select()
              .from(walletHolds)
              .where(eq(walletHolds.idempotencyKey, input.idempotencyKey))
              .limit(1);
            if (existing) return toHold(existing);
          }
          const [wallet] = await tx
            .select()
            .from(wallets)
            .where(eq(wallets.id, input.walletId))
            .for("update");
          if (!wallet) {
            throw new LedgerError("LEDGER_WALLET_NOT_FOUND", "Wallet was not found");
          }
          if (wallet.currency !== currency) {
            throw new LedgerError(
              "LEDGER_WALLET_CURRENCY_MISMATCH",
              "Hold currency does not match wallet currency",
            );
          }
          if (wallet.status !== "active") {
            throw new LedgerError("LEDGER_WALLET_INACTIVE", "Wallet is not active");
          }
          if (wallet.balanceMinor - wallet.heldMinor < input.amountMinor) {
            throw new LedgerError(
              "LEDGER_INSUFFICIENT_FUNDS",
              "Wallet has insufficient available balance for this hold",
            );
          }
          const [row] = await tx
            .insert(walletHolds)
            .values({
              walletId: wallet.id,
              currency,
              amountMinor: input.amountMinor,
              status: "active",
              reason: input.reason,
              idempotencyKey: input.idempotencyKey ?? null,
              expiresAt: input.expiresAt ?? null,
            })
            .returning();
          await tx
            .update(wallets)
            .set({ heldMinor: wallet.heldMinor + input.amountMinor, updatedAt: now() })
            .where(eq(wallets.id, wallet.id));
          await tx.insert(auditLogs).values({
            actorUserId: input.actorUserId ?? null,
            action: "ledger.hold_created",
            entityType: "wallet_hold",
            entityId: row!.id,
            currency,
            amountMinor: input.amountMinor,
            meta: { walletId: wallet.id },
          });
          return toHold(row!);
        }),
      );
    },

    async releaseHold(holdId, actorUserId) {
      return await persist(() =>
        database.transaction(async (tx) => {
          const [hold] = await tx
            .select()
            .from(walletHolds)
            .where(eq(walletHolds.id, holdId))
            .for("update");
          if (!hold) {
            throw new LedgerError("LEDGER_HOLD_NOT_FOUND", "Hold was not found");
          }
          if (hold.status !== "active") {
            throw new LedgerError("LEDGER_HOLD_NOT_ACTIVE", "Hold is not active");
          }
          const [wallet] = await tx
            .select()
            .from(wallets)
            .where(eq(wallets.id, hold.walletId))
            .for("update");
          if (!wallet) {
            throw new LedgerError("LEDGER_WALLET_NOT_FOUND", "Wallet was not found");
          }
          const at = now();
          await tx
            .update(wallets)
            .set({
              heldMinor: Math.max(0, wallet.heldMinor - hold.amountMinor),
              updatedAt: at,
            })
            .where(eq(wallets.id, wallet.id));
          const [row] = await tx
            .update(walletHolds)
            .set({ status: "released", releasedAt: at, updatedAt: at })
            .where(eq(walletHolds.id, hold.id))
            .returning();
          await tx.insert(auditLogs).values({
            actorUserId: actorUserId ?? null,
            action: "ledger.hold_released",
            entityType: "wallet_hold",
            entityId: hold.id,
            currency: hold.currency,
            amountMinor: hold.amountMinor,
            meta: { walletId: wallet.id },
          });
          return toHold(row!);
        }),
      );
    },

    async captureHold(input) {
      if (!input.idempotencyKey.trim()) {
        throw new LedgerError("LEDGER_IDEMPOTENCY_KEY_REQUIRED", "idempotencyKey is required");
      }
      return await persist(() =>
        database.transaction(async (tx) => {
          const [hold] = await tx
            .select()
            .from(walletHolds)
            .where(eq(walletHolds.id, input.holdId))
            .for("update");
          if (!hold) {
            throw new LedgerError("LEDGER_HOLD_NOT_FOUND", "Hold was not found");
          }
          if (hold.status !== "active") {
            throw new LedgerError("LEDGER_HOLD_NOT_ACTIVE", "Hold is not active");
          }
          const walletIds = [hold.walletId, input.destinationWalletId].sort();
          const rows = await tx
            .select()
            .from(wallets)
            .where(inArray(wallets.id, walletIds))
            .orderBy(asc(wallets.id))
            .for("update");
          const byId = new Map(rows.map((row) => [row.id, row]));
          const source = byId.get(hold.walletId);
          const destination = byId.get(input.destinationWalletId);
          if (!source || !destination) {
            throw new LedgerError("LEDGER_WALLET_NOT_FOUND", "Wallet was not found");
          }
          if (destination.currency !== hold.currency || source.currency !== hold.currency) {
            throw new LedgerError(
              "LEDGER_WALLET_CURRENCY_MISMATCH",
              "Capture wallets must match hold currency",
            );
          }
          if (destination.status !== "active") {
            throw new LedgerError("LEDGER_WALLET_INACTIVE", "Destination wallet is not active");
          }
          const [existing] = await tx
            .select()
            .from(ledgerTransactions)
            .where(eq(ledgerTransactions.idempotencyKey, input.idempotencyKey))
            .limit(1);
          if (existing) {
            const [row] = await tx
              .update(walletHolds)
              .set({
                status: "captured",
                capturedAt: now(),
                ledgerTransactionId: existing.id,
                updatedAt: now(),
              })
              .where(eq(walletHolds.id, hold.id))
              .returning();
            return toHold(row!);
          }
          const [posted] = await tx
            .insert(ledgerTransactions)
            .values({
              kind: "escrow_capture",
              currency: hold.currency,
              idempotencyKey: input.idempotencyKey,
              referenceType: "wallet_hold",
              referenceId: hold.id,
              actorUserId: input.actorUserId ?? null,
              meta: {},
            })
            .onConflictDoNothing({ target: ledgerTransactions.idempotencyKey })
            .returning();
          if (!posted) {
            throw new LedgerError(
              "LEDGER_PERSISTENCE_FAILED",
              "Capture idempotency race could not be resolved",
            );
          }
          const at = now();
          const sourceBalanceAfter = source.balanceMinor - hold.amountMinor;
          const destinationBalanceAfter = destination.balanceMinor + hold.amountMinor;
          await tx.insert(ledgerEntries).values([
            {
              transactionId: posted.id,
              walletId: source.id,
              currency: hold.currency,
              amountMinor: -hold.amountMinor,
              kind: "debit",
              sequence: 0,
              balanceAfterMinor: sourceBalanceAfter,
            },
            {
              transactionId: posted.id,
              walletId: destination.id,
              currency: hold.currency,
              amountMinor: hold.amountMinor,
              kind: "credit",
              sequence: 1,
              balanceAfterMinor: destinationBalanceAfter,
            },
          ]);
          await tx
            .update(wallets)
            .set({
              balanceMinor: sourceBalanceAfter,
              heldMinor: Math.max(0, source.heldMinor - hold.amountMinor),
              updatedAt: at,
            })
            .where(eq(wallets.id, source.id));
          await tx
            .update(wallets)
            .set({ balanceMinor: destinationBalanceAfter, updatedAt: at })
            .where(eq(wallets.id, destination.id));
          const [row] = await tx
            .update(walletHolds)
            .set({
              status: "captured",
              capturedAt: at,
              ledgerTransactionId: posted.id,
              updatedAt: at,
            })
            .where(eq(walletHolds.id, hold.id))
            .returning();
          await tx.insert(auditLogs).values({
            actorUserId: input.actorUserId ?? null,
            action: "ledger.hold_captured",
            entityType: "wallet_hold",
            entityId: hold.id,
            currency: hold.currency,
            amountMinor: hold.amountMinor,
            meta: { destinationWalletId: destination.id, ledgerTransactionId: posted.id },
          });
          return toHold(row!);
        }),
      );
    },

    async reconcile(currencyInput) {
      const currency = normalizeCurrency(currencyInput);
      return await persist(async () => {
        const walletRows = await database
          .select()
          .from(wallets)
          .where(eq(wallets.currency, currency));
        const discrepancies: {
          walletId: string;
          expectedMinor: number;
          actualMinor: number;
          deltaMinor: number;
        }[] = [];
        for (const wallet of walletRows) {
          const [sumRow] = await database
            .select({ total: sql<number>`coalesce(sum(${ledgerEntries.amountMinor}), 0)` })
            .from(ledgerEntries)
            .where(
              and(eq(ledgerEntries.walletId, wallet.id), eq(ledgerEntries.currency, currency)),
            );
          const expected = Number(sumRow?.total ?? 0);
          if (expected !== wallet.balanceMinor) {
            discrepancies.push({
              walletId: wallet.id,
              expectedMinor: expected,
              actualMinor: wallet.balanceMinor,
              deltaMinor: wallet.balanceMinor - expected,
            });
          }
        }
        const txRows = await database
          .select({
            transactionId: ledgerEntries.transactionId,
            total: sql<number>`sum(${ledgerEntries.amountMinor})`,
          })
          .from(ledgerEntries)
          .where(eq(ledgerEntries.currency, currency))
          .groupBy(ledgerEntries.transactionId);
        const unbalanced = txRows.filter((row) => Number(row.total) !== 0);
        return {
          currency,
          walletsChecked: walletRows.length,
          transactionsChecked: txRows.length,
          discrepancies,
          balanced: discrepancies.length === 0 && unbalanced.length === 0,
        };
      });
    },

    async record(entry) {
      return await persist(async () => {
        const [row] = await database
          .insert(auditLogs)
          .values({
            actorUserId: entry.actorUserId ?? null,
            action: entry.action,
            entityType: entry.entityType,
            entityId: entry.entityId ?? null,
            currency: entry.currency ? normalizeCurrency(entry.currency) : null,
            amountMinor: entry.amountMinor ?? null,
            meta: entry.meta ?? {},
          })
          .returning({ id: auditLogs.id });
        return { id: row!.id };
      });
    },
  };

  return service;
}

export type LedgerService = ReturnType<typeof createLedgerService>;
