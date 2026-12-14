import "server-only";

import { and, asc, desc, eq, gte, inArray, lt, lte, ne, or, sql } from "drizzle-orm";
import {
  db as defaultDb,
  ledgerEntries,
  ledgerTransactions,
  simulatedBankAccounts,
  walletHolds,
  walletTopups,
  walletWithdrawals,
  wallets,
} from "@repo/database";
import { normalizeCurrencyCode } from "@repo/kernel";
import { allowAllRiskPort, createLedgerService } from "../ledger/index";
import type { AuditPort, RiskPort } from "../ledger/ports";
import { isLedgerError } from "../ledger/errors";
import type {
  AddBankAccountInput,
  BankAccountRecord,
  CreateTopupInput,
  CreateWithdrawalInput,
  HistoryEntryRecord,
  ListHistoryInput,
  Page,
  TopupRecord,
  TransactionDetail,
  WalletActor,
  WalletActivity,
  WalletBalanceRecord,
  WalletHoldRecord,
  WalletSummary,
  WithdrawalRecord,
} from "./contracts";
import { WalletError, isWalletError } from "./errors";
import type { WalletLedgerPort, WalletPort } from "./ports";

type Database = typeof defaultDb;

export interface WalletServiceDependencies {
  database?: Database;
  ledger?: WalletLedgerPort;
  risk?: RiskPort;
  audit?: AuditPort;
  now?: () => Date;
}

function requireActor(actor: WalletActor): string {
  const userId = actor?.userId?.trim();
  if (!userId) {
    throw new WalletError("WALLET_UNAUTHENTICATED", "Authentication is required");
  }
  return userId;
}

function normalizeCurrency(currency: string): string {
  try {
    return normalizeCurrencyCode(currency);
  } catch {
    throw new WalletError("WALLET_INVALID_INPUT", "Currency code is invalid");
  }
}

function assertAmount(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new WalletError(
      "WALLET_INVALID_AMOUNT",
      "Amount must be a positive integer number of minor units",
    );
  }
}

function assertIdempotencyKey(key: string): string {
  const trimmed = key?.trim() ?? "";
  if (trimmed.length < 8 || trimmed.length > 128) {
    throw new WalletError("WALLET_INVALID_INPUT", "Idempotency key is invalid");
  }
  return trimmed;
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isWalletError(error)) throw error;
    if (isLedgerError(error)) throw mapLedgerError(error);
    throw new WalletError(
      "WALLET_PERSISTENCE_FAILED",
      "The wallet operation could not be committed",
      { cause: error },
    );
  }
}

function mapLedgerError(error: import("../ledger/errors").LedgerError): WalletError {
  switch (error.code) {
    case "LEDGER_INSUFFICIENT_FUNDS":
      return new WalletError("WALLET_INSUFFICIENT_FUNDS", "Insufficient available balance", {
        cause: error,
      });
    case "LEDGER_WALLET_NOT_FOUND":
      return new WalletError("WALLET_NOT_FOUND", "Wallet was not found", { cause: error });
    case "LEDGER_INVALID_AMOUNT":
      return new WalletError("WALLET_INVALID_AMOUNT", "Amount is invalid", { cause: error });
    case "LEDGER_INVALID_ENTRY":
    case "LEDGER_UNBALANCED":
    case "LEDGER_WALLET_CURRENCY_MISMATCH":
      return new WalletError("WALLET_INVALID_INPUT", "The request is invalid", {
        cause: error,
      });
    default:
      return new WalletError(
        "WALLET_PERSISTENCE_FAILED",
        "The wallet operation could not be committed",
        { cause: error },
      );
  }
}

function clampLimit(limit?: number): number {
  return Math.min(Math.max(limit ?? 20, 1), 100);
}

const ACTIVITY_MIN_DAYS = 7;
const ACTIVITY_MAX_DAYS = 90;

/** UTC day keys for the trailing window, oldest first. */
function activityDayKeys(days: number, at: Date): string[] {
  const end = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
  return Array.from({ length: days }, (_, index) =>
    new Date(end - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}

interface CursorPayload {
  createdAt: string;
  id: string;
}

function encodeCursor(createdAt: Date, id: string): string {
  const payload: CursorPayload = { createdAt: createdAt.toISOString(), id };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(cursor?: string): CursorPayload | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as CursorPayload;
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string") {
      throw new Error("bad cursor");
    }
    const at = new Date(parsed.createdAt);
    if (Number.isNaN(at.getTime())) throw new Error("bad cursor");
    return { createdAt: at.toISOString(), id: parsed.id };
  } catch {
    throw new WalletError("WALLET_INVALID_INPUT", "Pagination cursor is invalid");
  }
}

function toBalanceRow(row: typeof wallets.$inferSelect): WalletBalanceRecord {
  return {
    walletId: row.id,
    currency: row.currency,
    balanceMinor: row.balanceMinor,
    heldMinor: row.heldMinor,
    availableMinor: row.balanceMinor - row.heldMinor,
    status: row.status,
  };
}

function toBankAccount(row: typeof simulatedBankAccounts.$inferSelect): BankAccountRecord {
  return {
    id: row.id,
    label: row.accountLabel,
    accountNumberMasked: row.accountNumberMasked,
    currency: row.currency,
    status: row.status,
    isDefault: row.isDefault,
    createdAt: row.createdAt,
  };
}

function toTopup(row: typeof walletTopups.$inferSelect): TopupRecord {
  return {
    id: row.id,
    walletId: row.walletId,
    bankAccountId: row.bankAccountId,
    currency: row.currency,
    amountMinor: row.amountMinor,
    feeMinor: row.feeMinor,
    ledgerTransactionId: row.status === "completed" ? row.providerRef : null,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

function toWithdrawal(row: typeof walletWithdrawals.$inferSelect): WithdrawalRecord {
  return {
    id: row.id,
    walletId: row.walletId,
    bankAccountId: row.bankAccountId,
    currency: row.currency,
    amountMinor: row.amountMinor,
    feeMinor: row.feeMinor,
    netMinor: row.netMinor,
    ledgerTransactionId: row.status === "completed" ? row.providerRef : null,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

function toHold(row: typeof walletHolds.$inferSelect): WalletHoldRecord {
  return {
    id: row.id,
    walletId: row.walletId,
    currency: row.currency,
    amountMinor: row.amountMinor,
    status: row.status,
    reason: row.reason,
    expiresAt: row.expiresAt,
    releasedAt: row.releasedAt,
    capturedAt: row.capturedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createWalletService(deps: WalletServiceDependencies = {}): WalletPort {
  const database = deps.database ?? defaultDb;
  const ledger: WalletLedgerPort =
    deps.ledger ?? (createLedgerService({ database }) as unknown as WalletLedgerPort);
  const risk: RiskPort = deps.risk ?? allowAllRiskPort;
  const audit: AuditPort = deps.audit ?? ledger;
  const now = deps.now ?? (() => new Date());

  async function safeAudit(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    try {
      await audit.record(entry);
    } catch {
      // Supplementary audit must never undo or mask a committed money movement;
      // the ledger posting itself already wrote its audit row.
    }
  }

  async function ownWallets(userId: string): Promise<(typeof wallets.$inferSelect)[]> {
    return await database
      .select()
      .from(wallets)
      .where(and(eq(wallets.ownerUserId, userId), eq(wallets.kind, "user")))
      .orderBy(asc(wallets.currency), asc(wallets.createdAt));
  }

  async function ensureUserWallet(
    userId: string,
    currency: string,
  ): Promise<typeof wallets.$inferSelect> {
    const existing = await database
      .select()
      .from(wallets)
      .where(
        and(
          eq(wallets.ownerUserId, userId),
          eq(wallets.kind, "user"),
          eq(wallets.currency, currency),
        ),
      )
      .orderBy(asc(wallets.createdAt))
      .limit(1);
    if (existing[0]) return existing[0];
    const [created] = await database
      .insert(wallets)
      .values({
        ownerUserId: userId,
        kind: "user",
        label: `user ${currency}`,
        currency,
        balanceMinor: 0,
        heldMinor: 0,
        status: "active",
      })
      .returning();
    return created!;
  }

  async function findClearingWallet(currency: string): Promise<typeof wallets.$inferSelect> {
    const [row] = await database
      .select()
      .from(wallets)
      .where(
        and(
          eq(wallets.kind, "system"),
          eq(wallets.systemKind, "clearing"),
          eq(wallets.currency, currency),
        ),
      )
      .orderBy(asc(wallets.createdAt))
      .limit(1);
    if (!row) {
      throw new WalletError(
        "WALLET_CLEARING_NOT_FOUND",
        "Simulated clearing wallet is not available",
      );
    }
    return row;
  }

  async function resolveBankAccount(
    userId: string,
    currency: string,
    bankAccountId?: string,
    options?: { allowInactive?: boolean },
  ): Promise<typeof simulatedBankAccounts.$inferSelect> {
    if (bankAccountId) {
      const [row] = await database
        .select()
        .from(simulatedBankAccounts)
        .where(eq(simulatedBankAccounts.id, bankAccountId))
        .limit(1);
      if (!row || row.userId !== userId || (!options?.allowInactive && row.status !== "active")) {
        throw new WalletError(
          "WALLET_BANK_ACCOUNT_NOT_FOUND",
          "Simulated bank account was not found",
        );
      }
      if (row.currency !== currency) {
        throw new WalletError(
          "WALLET_BANK_CURRENCY_MISMATCH",
          "Bank account currency does not match the wallet currency",
        );
      }
      return row;
    }
    const candidates = await database
      .select()
      .from(simulatedBankAccounts)
      .where(
        and(
          eq(simulatedBankAccounts.userId, userId),
          eq(simulatedBankAccounts.status, "active"),
          eq(simulatedBankAccounts.currency, currency),
        ),
      )
      .orderBy(desc(simulatedBankAccounts.isDefault), asc(simulatedBankAccounts.createdAt));
    if (!candidates[0]) {
      throw new WalletError(
        "WALLET_BANK_ACCOUNT_REQUIRED",
        "A simulated bank account is required for this currency",
      );
    }
    return candidates[0];
  }

  async function evaluateRisk(input: {
    action: string;
    userId: string;
    walletId: string;
    currency: string;
    amountMinor: number;
    bankAccountId: string;
  }): Promise<void> {
    const result = await risk.evaluate({
      action: input.action,
      actorUserId: input.userId,
      walletId: input.walletId,
      currency: input.currency,
      amountMinor: input.amountMinor,
      meta: { bankAccountId: input.bankAccountId },
    });
    if (result.decision === "allow") return;
    const code =
      result.decision === "block"
        ? "WALLET_RISK_BLOCKED"
        : result.decision === "challenge"
          ? "WALLET_RISK_CHALLENGE_REQUIRED"
          : "WALLET_RISK_HOLD";
    throw new WalletError(code, "The operation was stopped by risk policy", {
      meta: { decision: result.decision, score: result.score },
    });
  }

  function pageRows<T extends { createdAt: Date; id: string }>(rows: T[], limit: number): Page<T> {
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items[items.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  const service: WalletPort = {
    async getSummary(actor) {
      const userId = requireActor(actor);
      return await persist(async (): Promise<WalletSummary> => {
        const rows = await ownWallets(userId);
        const heldByCurrency = new Map<string, number>();
        for (const row of rows) {
          heldByCurrency.set(row.currency, (heldByCurrency.get(row.currency) ?? 0) + row.heldMinor);
        }
        return {
          wallets: rows.map(toBalanceRow),
          totalHeldMinorByCurrency: [...heldByCurrency.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([currency, heldMinor]) => ({ currency, heldMinor })),
        };
      });
    },

    async listBalances(actor, input = {}) {
      const userId = requireActor(actor);
      return await persist(async () => {
        let rows = await ownWallets(userId);
        if (input.currency) {
          const currency = normalizeCurrency(input.currency);
          rows = rows.filter((row) => row.currency === currency);
        }
        return { items: rows.map(toBalanceRow) };
      });
    },

    async listHolds(actor, input = {}) {
      const userId = requireActor(actor);
      return await persist(async () => {
        const owned = await ownWallets(userId);
        const walletIds = owned.map((row) => row.id);
        if (walletIds.length === 0) return { items: [], nextCursor: null };
        const status = input.status?.trim() || "active";
        const currency = input.currency ? normalizeCurrency(input.currency) : undefined;
        const limit = clampLimit(input.limit);
        const cursor = decodeCursor(input.cursor);
        const conditions = [
          inArray(walletHolds.walletId, walletIds),
          eq(walletHolds.status, status),
        ];
        if (currency) conditions.push(eq(walletHolds.currency, currency));
        if (cursor) {
          conditions.push(
            or(
              lt(walletHolds.createdAt, new Date(cursor.createdAt)),
              and(
                eq(walletHolds.createdAt, new Date(cursor.createdAt)),
                lt(walletHolds.id, cursor.id),
              ),
            )!,
          );
        }
        const rows = await database
          .select()
          .from(walletHolds)
          .where(and(...conditions))
          .orderBy(desc(walletHolds.createdAt), desc(walletHolds.id))
          .limit(limit + 1);
        return pageRows(rows.map(toHold), limit);
      });
    },

    async listBankAccounts(actor, input = {}) {
      const userId = requireActor(actor);
      return await persist(async () => {
        const limit = clampLimit(input.limit);
        const cursor = decodeCursor(input.cursor);
        const conditions = [
          eq(simulatedBankAccounts.userId, userId),
          eq(simulatedBankAccounts.status, "active"),
        ];
        if (cursor) {
          conditions.push(
            or(
              lt(simulatedBankAccounts.createdAt, new Date(cursor.createdAt)),
              and(
                eq(simulatedBankAccounts.createdAt, new Date(cursor.createdAt)),
                lt(simulatedBankAccounts.id, cursor.id),
              ),
            )!,
          );
        }
        const rows = await database
          .select()
          .from(simulatedBankAccounts)
          .where(and(...conditions))
          .orderBy(desc(simulatedBankAccounts.createdAt), desc(simulatedBankAccounts.id))
          .limit(limit + 1);
        const page = pageRows(rows.map(toBankAccount), limit);
        // Surface the default first within the returned page.
        page.items.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
        return page;
      });
    },

    async addBankAccount(actor, input: AddBankAccountInput) {
      const userId = requireActor(actor);
      const label = input.label?.trim();
      const masked = input.accountNumberMasked?.trim();
      if (!label || label.length > 120 || !masked || masked.length < 4 || masked.length > 64) {
        throw new WalletError("WALLET_INVALID_INPUT", "Bank account details are invalid");
      }
      const currency = normalizeCurrency(input.currency);
      return await persist(async () => {
        const created = await database.transaction(async (tx) => {
          const actives = await tx
            .select({ id: simulatedBankAccounts.id })
            .from(simulatedBankAccounts)
            .where(
              and(
                eq(simulatedBankAccounts.userId, userId),
                eq(simulatedBankAccounts.status, "active"),
              ),
            )
            .limit(1);
          const makeDefault = input.isDefault === true || actives.length === 0;
          if (makeDefault) {
            await tx
              .update(simulatedBankAccounts)
              .set({ isDefault: false, updatedAt: now() })
              .where(
                and(
                  eq(simulatedBankAccounts.userId, userId),
                  eq(simulatedBankAccounts.isDefault, true),
                ),
              );
          }
          const [row] = await tx
            .insert(simulatedBankAccounts)
            .values({
              userId,
              accountLabel: label,
              accountNumberMasked: masked,
              currency,
              status: "active",
              isDefault: makeDefault,
            })
            .returning();
          return row!;
        });
        await safeAudit({
          actorUserId: userId,
          action: "wallet.bank_account_added",
          entityType: "simulated_bank_account",
          entityId: created.id,
          currency,
          meta: { isDefault: created.isDefault },
        });
        return toBankAccount(created);
      });
    },

    async removeBankAccount(actor, input) {
      const userId = requireActor(actor);
      return await persist(async () => {
        const [row] = await database
          .select()
          .from(simulatedBankAccounts)
          .where(eq(simulatedBankAccounts.id, input.bankAccountId))
          .limit(1);
        if (!row || row.userId !== userId) {
          throw new WalletError(
            "WALLET_BANK_ACCOUNT_NOT_FOUND",
            "Simulated bank account was not found",
          );
        }
        if (row.status !== "removed") {
          await database.transaction(async (tx) => {
            await tx
              .update(simulatedBankAccounts)
              .set({ status: "removed", isDefault: false, updatedAt: now() })
              .where(eq(simulatedBankAccounts.id, row.id));
            if (row.isDefault) {
              const [next] = await tx
                .select({ id: simulatedBankAccounts.id })
                .from(simulatedBankAccounts)
                .where(
                  and(
                    eq(simulatedBankAccounts.userId, userId),
                    eq(simulatedBankAccounts.status, "active"),
                    ne(simulatedBankAccounts.id, row.id),
                  ),
                )
                .orderBy(asc(simulatedBankAccounts.createdAt))
                .limit(1);
              if (next) {
                await tx
                  .update(simulatedBankAccounts)
                  .set({ isDefault: true, updatedAt: now() })
                  .where(eq(simulatedBankAccounts.id, next.id));
              }
            }
          });
          await safeAudit({
            actorUserId: userId,
            action: "wallet.bank_account_removed",
            entityType: "simulated_bank_account",
            entityId: row.id,
            currency: row.currency,
          });
        }
        return { removed: true };
      });
    },

    async createTopup(actor, input: CreateTopupInput) {
      const userId = requireActor(actor);
      assertAmount(input.amountMinor);
      const currency = normalizeCurrency(input.currency);
      const idempotencyKey = assertIdempotencyKey(input.idempotencyKey);
      return await persist(async () => {
        const [existing] = await database
          .select()
          .from(walletTopups)
          .where(eq(walletTopups.idempotencyKey, idempotencyKey))
          .limit(1);
        if (existing) {
          if (existing.userId !== userId) {
            throw new WalletError(
              "WALLET_IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used",
            );
          }
          if (
            existing.amountMinor !== input.amountMinor ||
            existing.currency !== currency ||
            (input.bankAccountId &&
              existing.bankAccountId &&
              existing.bankAccountId !== input.bankAccountId)
          ) {
            throw new WalletError(
              "WALLET_IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used with different details",
            );
          }
          if (existing.status === "completed") return toTopup(existing);
          return await completeTopup(existing, true);
        }

        const wallet = await ensureUserWallet(userId, currency);
        const clearing = await findClearingWallet(currency);
        const bank = await resolveBankAccount(userId, currency, input.bankAccountId);
        await evaluateRisk({
          action: "topup",
          userId,
          walletId: wallet.id,
          currency,
          amountMinor: input.amountMinor,
          bankAccountId: bank.id,
        });
        const insertedRows = await database
          .insert(walletTopups)
          .values({
            userId,
            walletId: wallet.id,
            bankAccountId: bank.id,
            currency,
            amountMinor: input.amountMinor,
            feeMinor: 0,
            status: "pending",
            idempotencyKey,
          })
          .onConflictDoNothing({ target: walletTopups.idempotencyKey })
          .returning();
        if (!insertedRows[0]) {
          const [raced] = await database
            .select()
            .from(walletTopups)
            .where(eq(walletTopups.idempotencyKey, idempotencyKey))
            .limit(1);
          if (!raced || raced.userId !== userId) {
            throw new WalletError(
              "WALLET_IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used",
            );
          }
          if (raced.status === "completed") return toTopup(raced);
          return await completeTopup(raced, true);
        }
        return await completeTopup(insertedRows[0], false, { wallet, clearing });

        async function completeTopup(
          row: typeof walletTopups.$inferSelect,
          reResolve: boolean,
          preResolved?: {
            wallet: typeof wallets.$inferSelect;
            clearing: typeof wallets.$inferSelect;
          },
        ): Promise<TopupRecord> {
          const walletRow = preResolved?.wallet ?? (await ensureUserWallet(userId, currency));
          const clearingRow = preResolved?.clearing ?? (await findClearingWallet(currency));
          if (reResolve) {
            await evaluateRisk({
              action: "topup",
              userId,
              walletId: walletRow.id,
              currency,
              amountMinor: row.amountMinor,
              bankAccountId: row.bankAccountId ?? "",
            });
          }
          let postedId: string;
          try {
            const posted = await ledger.postTransaction({
              kind: "topup",
              currency,
              idempotencyKey: `wallet-topup:${row.id}`,
              actorUserId: userId,
              referenceType: "wallet_topup",
              referenceId: row.id,
              meta: { bankAccountId: row.bankAccountId },
              entries: [
                { walletId: clearingRow.id, amountMinor: -row.amountMinor, currency },
                { walletId: walletRow.id, amountMinor: row.amountMinor, currency },
              ],
            });
            postedId = posted.id;
          } catch (error) {
            await database
              .update(walletTopups)
              .set({ status: "failed", updatedAt: now() })
              .where(eq(walletTopups.id, row.id));
            throw error;
          }
          const [updated] = await database
            .update(walletTopups)
            .set({
              status: "completed",
              completedAt: now(),
              providerRef: postedId,
              updatedAt: now(),
            })
            .where(eq(walletTopups.id, row.id))
            .returning();
          await safeAudit({
            actorUserId: userId,
            action: "wallet.topup_completed",
            entityType: "wallet_topup",
            entityId: row.id,
            currency,
            amountMinor: row.amountMinor,
            meta: { ledgerTransactionId: postedId, bankAccountId: row.bankAccountId },
          });
          return toTopup(updated!);
        }
      });
    },

    async listTopups(actor, input = {}) {
      const userId = requireActor(actor);
      return await persist(async () => {
        const limit = clampLimit(input.limit);
        const cursor = decodeCursor(input.cursor);
        const conditions = [eq(walletTopups.userId, userId)];
        if (input.currency)
          conditions.push(eq(walletTopups.currency, normalizeCurrency(input.currency)));
        if (input.status) conditions.push(eq(walletTopups.status, input.status.trim()));
        if (cursor) {
          conditions.push(
            or(
              lt(walletTopups.createdAt, new Date(cursor.createdAt)),
              and(
                eq(walletTopups.createdAt, new Date(cursor.createdAt)),
                lt(walletTopups.id, cursor.id),
              ),
            )!,
          );
        }
        const rows = await database
          .select()
          .from(walletTopups)
          .where(and(...conditions))
          .orderBy(desc(walletTopups.createdAt), desc(walletTopups.id))
          .limit(limit + 1);
        return pageRows(rows.map(toTopup), limit);
      });
    },

    async getTopup(actor, input) {
      const userId = requireActor(actor);
      return await persist(async () => {
        const [row] = await database
          .select()
          .from(walletTopups)
          .where(and(eq(walletTopups.id, input.topupId), eq(walletTopups.userId, userId)))
          .limit(1);
        if (!row) throw new WalletError("WALLET_NOT_FOUND", "Top-up was not found");
        return toTopup(row);
      });
    },

    async createWithdrawal(actor, input: CreateWithdrawalInput) {
      const userId = requireActor(actor);
      assertAmount(input.amountMinor);
      const currency = normalizeCurrency(input.currency);
      const idempotencyKey = assertIdempotencyKey(input.idempotencyKey);
      return await persist(async () => {
        const [existing] = await database
          .select()
          .from(walletWithdrawals)
          .where(eq(walletWithdrawals.idempotencyKey, idempotencyKey))
          .limit(1);
        if (existing) {
          if (existing.userId !== userId) {
            throw new WalletError(
              "WALLET_IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used",
            );
          }
          if (
            existing.amountMinor !== input.amountMinor ||
            existing.currency !== currency ||
            (input.bankAccountId &&
              existing.bankAccountId &&
              existing.bankAccountId !== input.bankAccountId)
          ) {
            throw new WalletError(
              "WALLET_IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used with different details",
            );
          }
          if (existing.status === "completed") return toWithdrawal(existing);
          return await completeWithdrawal(existing, true);
        }

        const wallet = await ensureUserWallet(userId, currency);
        const clearing = await findClearingWallet(currency);
        const bank = await resolveBankAccount(userId, currency, input.bankAccountId);
        if (wallet.balanceMinor - wallet.heldMinor < input.amountMinor) {
          throw new WalletError("WALLET_INSUFFICIENT_FUNDS", "Insufficient available balance");
        }
        await evaluateRisk({
          action: "withdrawal",
          userId,
          walletId: wallet.id,
          currency,
          amountMinor: input.amountMinor,
          bankAccountId: bank.id,
        });
        const insertedRows = await database
          .insert(walletWithdrawals)
          .values({
            userId,
            walletId: wallet.id,
            bankAccountId: bank.id,
            currency,
            amountMinor: input.amountMinor,
            feeMinor: 0,
            netMinor: input.amountMinor,
            status: "pending",
            idempotencyKey,
          })
          .onConflictDoNothing({ target: walletWithdrawals.idempotencyKey })
          .returning();
        if (!insertedRows[0]) {
          const [raced] = await database
            .select()
            .from(walletWithdrawals)
            .where(eq(walletWithdrawals.idempotencyKey, idempotencyKey))
            .limit(1);
          if (!raced || raced.userId !== userId) {
            throw new WalletError(
              "WALLET_IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used",
            );
          }
          if (raced.status === "completed") return toWithdrawal(raced);
          return await completeWithdrawal(raced, true);
        }
        return await completeWithdrawal(insertedRows[0], false, { wallet, clearing });

        async function completeWithdrawal(
          row: typeof walletWithdrawals.$inferSelect,
          reResolve: boolean,
          preResolved?: {
            wallet: typeof wallets.$inferSelect;
            clearing: typeof wallets.$inferSelect;
          },
        ): Promise<WithdrawalRecord> {
          const walletRow = preResolved?.wallet ?? (await ensureUserWallet(userId, currency));
          const clearingRow = preResolved?.clearing ?? (await findClearingWallet(currency));
          if (reResolve) {
            if (walletRow.balanceMinor - walletRow.heldMinor < row.amountMinor) {
              throw new WalletError("WALLET_INSUFFICIENT_FUNDS", "Insufficient available balance");
            }
            await evaluateRisk({
              action: "withdrawal",
              userId,
              walletId: walletRow.id,
              currency,
              amountMinor: row.amountMinor,
              bankAccountId: row.bankAccountId ?? "",
            });
          }
          let postedId: string;
          try {
            const posted = await ledger.postTransaction({
              kind: "withdrawal",
              currency,
              idempotencyKey: `wallet-withdrawal:${row.id}`,
              actorUserId: userId,
              referenceType: "wallet_withdrawal",
              referenceId: row.id,
              meta: { bankAccountId: row.bankAccountId },
              entries: [
                { walletId: walletRow.id, amountMinor: -row.amountMinor, currency },
                { walletId: clearingRow.id, amountMinor: row.amountMinor, currency },
              ],
            });
            postedId = posted.id;
          } catch (error) {
            await database
              .update(walletWithdrawals)
              .set({ status: "failed", updatedAt: now() })
              .where(eq(walletWithdrawals.id, row.id));
            throw error;
          }
          const [updated] = await database
            .update(walletWithdrawals)
            .set({
              status: "completed",
              completedAt: now(),
              providerRef: postedId,
              updatedAt: now(),
            })
            .where(eq(walletWithdrawals.id, row.id))
            .returning();
          await safeAudit({
            actorUserId: userId,
            action: "wallet.withdrawal_completed",
            entityType: "wallet_withdrawal",
            entityId: row.id,
            currency,
            amountMinor: row.amountMinor,
            meta: { ledgerTransactionId: postedId, bankAccountId: row.bankAccountId },
          });
          return toWithdrawal(updated!);
        }
      });
    },

    async listWithdrawals(actor, input = {}) {
      const userId = requireActor(actor);
      return await persist(async () => {
        const limit = clampLimit(input.limit);
        const cursor = decodeCursor(input.cursor);
        const conditions = [eq(walletWithdrawals.userId, userId)];
        if (input.currency)
          conditions.push(eq(walletWithdrawals.currency, normalizeCurrency(input.currency)));
        if (input.status) conditions.push(eq(walletWithdrawals.status, input.status.trim()));
        if (cursor) {
          conditions.push(
            or(
              lt(walletWithdrawals.createdAt, new Date(cursor.createdAt)),
              and(
                eq(walletWithdrawals.createdAt, new Date(cursor.createdAt)),
                lt(walletWithdrawals.id, cursor.id),
              ),
            )!,
          );
        }
        const rows = await database
          .select()
          .from(walletWithdrawals)
          .where(and(...conditions))
          .orderBy(desc(walletWithdrawals.createdAt), desc(walletWithdrawals.id))
          .limit(limit + 1);
        return pageRows(rows.map(toWithdrawal), limit);
      });
    },

    async getWithdrawal(actor, input) {
      const userId = requireActor(actor);
      return await persist(async () => {
        const [row] = await database
          .select()
          .from(walletWithdrawals)
          .where(
            and(eq(walletWithdrawals.id, input.withdrawalId), eq(walletWithdrawals.userId, userId)),
          )
          .limit(1);
        if (!row) throw new WalletError("WALLET_NOT_FOUND", "Withdrawal was not found");
        return toWithdrawal(row);
      });
    },

    async listHistory(actor, input: ListHistoryInput = {}) {
      const userId = requireActor(actor);
      return await persist(async () => {
        if (input.status) {
          const status = input.status.trim().toLowerCase();
          if (status !== "completed" && status !== "posted") {
            return { items: [], nextCursor: null } satisfies Page<HistoryEntryRecord>;
          }
        }
        const owned = await ownWallets(userId);
        let walletIds = owned.map((row) => row.id);
        if (input.walletId) {
          if (!walletIds.includes(input.walletId)) {
            throw new WalletError("WALLET_NOT_FOUND", "Wallet was not found");
          }
          walletIds = [input.walletId];
        }
        if (walletIds.length === 0) return { items: [], nextCursor: null };
        const limit = clampLimit(input.limit);
        const cursor = decodeCursor(input.cursor);
        const conditions = [inArray(ledgerEntries.walletId, walletIds)];
        if (input.currency)
          conditions.push(eq(ledgerEntries.currency, normalizeCurrency(input.currency)));
        if (input.kind) conditions.push(eq(ledgerTransactions.kind, input.kind.trim()));
        if (input.from) {
          const from = new Date(input.from);
          if (Number.isNaN(from.getTime()))
            throw new WalletError("WALLET_INVALID_INPUT", "Invalid date filter");
          conditions.push(gte(ledgerEntries.createdAt, from));
        }
        if (input.to) {
          const to = new Date(input.to);
          if (Number.isNaN(to.getTime()))
            throw new WalletError("WALLET_INVALID_INPUT", "Invalid date filter");
          conditions.push(lte(ledgerEntries.createdAt, to));
        }
        if (cursor) {
          conditions.push(
            or(
              lt(ledgerEntries.createdAt, new Date(cursor.createdAt)),
              and(
                eq(ledgerEntries.createdAt, new Date(cursor.createdAt)),
                lt(ledgerEntries.id, cursor.id),
              ),
            )!,
          );
        }
        const rows = await database
          .select({
            id: ledgerEntries.id,
            transactionId: ledgerEntries.transactionId,
            walletId: ledgerEntries.walletId,
            entryKind: ledgerEntries.kind,
            transactionKind: ledgerTransactions.kind,
            currency: ledgerEntries.currency,
            amountMinor: ledgerEntries.amountMinor,
            balanceAfterMinor: ledgerEntries.balanceAfterMinor,
            createdAt: ledgerEntries.createdAt,
          })
          .from(ledgerEntries)
          .innerJoin(ledgerTransactions, eq(ledgerTransactions.id, ledgerEntries.transactionId))
          .where(and(...conditions))
          .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
          .limit(limit + 1);
        return pageRows(rows, limit);
      });
    },

    async getActivity(actor, input = {}) {
      const userId = requireActor(actor);
      const days = Math.min(Math.max(input.days ?? 30, ACTIVITY_MIN_DAYS), ACTIVITY_MAX_DAYS);
      const currency = input.currency ? normalizeCurrency(input.currency) : null;
      return await persist(async (): Promise<WalletActivity> => {
        const owned = await ownWallets(userId);
        const walletIds = currency
          ? owned.filter((row) => row.currency === currency).map((row) => row.id)
          : owned.map((row) => row.id);
        const dayKeys = activityDayKeys(days, now());
        const from = new Date(`${dayKeys[0]}T00:00:00.000Z`);
        if (walletIds.length === 0) {
          return {
            days,
            currency,
            buckets: dayKeys.map((date) => ({
              date,
              inflowMinor: 0,
              outflowMinor: 0,
              entries: 0,
            })),
            byKind: [],
            totalInflowMinor: 0,
            totalOutflowMinor: 0,
            entryCount: 0,
          };
        }

        const conditions = [
          inArray(ledgerEntries.walletId, walletIds),
          gte(ledgerEntries.createdAt, from),
        ];
        if (currency) conditions.push(eq(ledgerEntries.currency, currency));

        const dayExpression = sql<string>`to_char(date_trunc('day', ${ledgerEntries.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`;
        const dayRows = await database
          .select({
            date: dayExpression,
            inflowMinor: sql<string>`coalesce(sum(case when ${ledgerEntries.amountMinor} > 0 then ${ledgerEntries.amountMinor} else 0 end), 0)`,
            outflowMinor: sql<string>`coalesce(sum(case when ${ledgerEntries.amountMinor} < 0 then -${ledgerEntries.amountMinor} else 0 end), 0)`,
            entries: sql<string>`count(*)`,
          })
          .from(ledgerEntries)
          .where(and(...conditions))
          .groupBy(sql`1`)
          .orderBy(sql`1`);

        const byDay = new Map(
          dayRows.map((row) => [
            row.date,
            {
              inflowMinor: Number(row.inflowMinor),
              outflowMinor: Number(row.outflowMinor),
              entries: Number(row.entries),
            },
          ]),
        );
        const buckets = dayKeys.map((date) => ({
          date,
          ...(byDay.get(date) ?? { inflowMinor: 0, outflowMinor: 0, entries: 0 }),
        }));

        const kindRows = await database
          .select({
            kind: ledgerTransactions.kind,
            inflowMinor: sql<string>`coalesce(sum(case when ${ledgerEntries.amountMinor} > 0 then ${ledgerEntries.amountMinor} else 0 end), 0)`,
            outflowMinor: sql<string>`coalesce(sum(case when ${ledgerEntries.amountMinor} < 0 then -${ledgerEntries.amountMinor} else 0 end), 0)`,
            count: sql<string>`count(*)`,
          })
          .from(ledgerEntries)
          .innerJoin(ledgerTransactions, eq(ledgerTransactions.id, ledgerEntries.transactionId))
          .where(and(...conditions))
          .groupBy(ledgerTransactions.kind)
          .orderBy(sql`count(*) desc`)
          .limit(6);

        return {
          days,
          currency,
          buckets,
          byKind: kindRows.map((row) => ({
            kind: row.kind,
            inflowMinor: Number(row.inflowMinor),
            outflowMinor: Number(row.outflowMinor),
            count: Number(row.count),
          })),
          totalInflowMinor: buckets.reduce((sum, bucket) => sum + bucket.inflowMinor, 0),
          totalOutflowMinor: buckets.reduce((sum, bucket) => sum + bucket.outflowMinor, 0),
          entryCount: buckets.reduce((sum, bucket) => sum + bucket.entries, 0),
        };
      });
    },

    async getTransaction(actor, input) {
      const userId = requireActor(actor);
      return await persist(async (): Promise<TransactionDetail> => {
        const [tx] = await database
          .select()
          .from(ledgerTransactions)
          .where(eq(ledgerTransactions.id, input.transactionId))
          .limit(1);
        if (!tx) {
          throw new WalletError("WALLET_TRANSACTION_NOT_FOUND", "Transaction was not found");
        }
        const owned = await ownWallets(userId);
        const ownIds = new Set(owned.map((row) => row.id));
        const entries = await database
          .select()
          .from(ledgerEntries)
          .where(eq(ledgerEntries.transactionId, tx.id))
          .orderBy(asc(ledgerEntries.sequence));
        if (!entries.some((entry) => ownIds.has(entry.walletId))) {
          throw new WalletError("WALLET_TRANSACTION_NOT_FOUND", "Transaction was not found");
        }
        const ownEntries = entries.filter((entry) => ownIds.has(entry.walletId));
        return {
          transactionId: tx.id,
          kind: tx.kind,
          currency: tx.currency,
          createdAt: tx.createdAt,
          referenceType: tx.referenceType,
          referenceId: tx.referenceId,
          actorUserId: tx.actorUserId,
          ownAmountMinor: ownEntries.reduce((sum, entry) => sum + entry.amountMinor, 0),
          entries: entries.map((entry) => ({
            id: entry.id,
            walletId: entry.walletId,
            currency: entry.currency,
            amountMinor: entry.amountMinor,
            entryKind: entry.kind,
            balanceAfterMinor: entry.balanceAfterMinor,
            isOwn: ownIds.has(entry.walletId),
          })),
        };
      });
    },
  };

  return service;
}

export type WalletService = ReturnType<typeof createWalletService>;
