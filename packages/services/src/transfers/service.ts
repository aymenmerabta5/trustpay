import "server-only";

import { and, desc, eq, or, sql } from "drizzle-orm";
import { db as defaultDb, paymentRequests, transfers, walletHolds } from "@repo/database";
import { createLedgerService, isLedgerError, type AuditPort, type RiskPort } from "../ledger/index";
import {
  createLedgerServiceForRequest,
  createRiskPortForRequest,
} from "../application/composition/ledger";
import { createDrizzleTransferDirectory, createTransferNotifier } from "./adapters";
import { createSafetyService } from "../safety/service";
import type {
  CreatePaymentRequestInput,
  PayPaymentRequestInput,
  PayPaymentRequestResult,
  PaymentRequestRecord,
  SendTransferInput,
  SendTransferResult,
  TransferActor,
  TransferRecord,
} from "./contracts";
import { TransferError, isTransferError } from "./errors";
import type {
  TransferDirectoryPort,
  TransferLedgerPort,
  TransferNotifierPort,
  TransferSafetyPort,
} from "./ports";
import {
  PAYMENT_REQUEST_DEFAULT_EXPIRY_DAYS,
  assertPositiveAmountMinor,
  computeTransferFee,
  convertFxMinor,
  normalizeCurrencyCode,
} from "./pure";

export { TRANSFER_FEE_POLICY } from "./pure";

type Database = typeof defaultDb;
type TransferRow = typeof transfers.$inferSelect;
type PaymentRequestRow = typeof paymentRequests.$inferSelect;

export interface TransfersServiceDependencies {
  database?: Database;
  ledger?: TransferLedgerPort;
  risk?: RiskPort;
  audit?: AuditPort;
  directory?: TransferDirectoryPort;
  notifier?: TransferNotifierPort;
  safety?: TransferSafetyPort;
  now?: () => Date;
}

function toTransferRecord(row: TransferRow): TransferRecord {
  return {
    id: row.id,
    senderUserId: row.senderUserId,
    recipientUserId: row.recipientUserId,
    recipientIdentifier: row.recipientIdentifier,
    currency: row.currency,
    amountMinor: row.amountMinor,
    feeMinor: row.feeMinor,
    netMinor: row.netMinor,
    status: row.status,
    note: row.note,
    idempotencyKey: row.idempotencyKey,
    ledgerTransactionId: row.ledgerTransactionId,
    riskDecision: row.riskDecision,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

function toPaymentRequestRecord(row: PaymentRequestRow): PaymentRequestRecord {
  return {
    id: row.id,
    requesterUserId: row.requesterUserId,
    payerUserId: row.payerUserId,
    payerIdentifier: row.payerIdentifier,
    currency: row.currency,
    amountMinor: row.amountMinor,
    feeMinor: row.feeMinor,
    note: row.note,
    status: row.status,
    expiresAt: row.expiresAt,
    paidTransferId: row.paidTransferId,
    createdAt: row.createdAt,
    // Frozen schema has no token column; the id is the shareable token.
    token: row.id,
  };
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isTransferError(error) || isLedgerError(error)) throw error;
    throw new TransferError("TRANSFER_PERSISTENCE_FAILED", "The transfer could not be committed", {
      cause: error,
    });
  }
}

function mapLedgerError(error: unknown): never {
  if (isTransferError(error)) throw error;
  if (isLedgerError(error)) {
    if (error.code === "LEDGER_INSUFFICIENT_FUNDS") {
      throw new TransferError("TRANSFER_INSUFFICIENT_FUNDS", "Insufficient available balance", {
        cause: error,
      });
    }
    if (error.code === "LEDGER_WALLET_NOT_FOUND") {
      throw new TransferError("TRANSFER_WALLET_NOT_FOUND", "Wallet was not found", {
        cause: error,
      });
    }
  }
  throw error;
}

export function createTransfersService(deps: TransfersServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const ledger: TransferLedgerPort = deps.ledger ?? createLedgerService();
  const risk: RiskPort = deps.risk ?? createRiskPortForRequest();
  const audit: AuditPort = deps.audit ?? ledger;
  const directory: TransferDirectoryPort =
    deps.directory ?? createDrizzleTransferDirectory(database);
  const notifier: TransferNotifierPort = deps.notifier ?? createTransferNotifier();
  const safety: TransferSafetyPort | null = deps.safety ?? null;
  const now = deps.now ?? (() => new Date());

  async function notify(
    input: Parameters<TransferNotifierPort["publishToUser"]>[0],
  ): Promise<void> {
    try {
      await notifier.publishToUser(input);
    } catch {
      // Notifications are best-effort and must never fail money movement.
    }
  }

  async function recordAudit(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    try {
      await audit.record(entry);
    } catch {
      // The ledger posts its own audit rows; domain audit is best-effort
      // when a custom AuditPort is injected, but never block the transfer.
    }
  }

  /**
   * Daily-limit critical section around check-and-post.
   *
   * A per-sender Postgres advisory lock serializes concurrent payments from
   * the same account: the safety check and the ledger post (which commits on
   * its own connection) both run while the lock is held, so a second payment
   * cannot pass the check before the first one's post is visible. A preflight
   * alone races; this is the enforcement point.
   */
  async function withDailyLimit<T>(
    actor: TransferActor,
    amountMinor: number,
    currency: string,
    work: () => Promise<T>,
  ): Promise<T> {
    if (!safety) return await work();
    return await database.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`payment-limit:${actor.userId}`}))`,
      );
      try {
        await safety.assertPaymentAllowed(
          { userId: actor.userId, role: actor.role ?? "user" },
          { amountMinor, currency },
        );
      } catch (error) {
        const code =
          error && typeof error === "object" && "code" in error
            ? (error as { code?: unknown }).code
            : null;
        if (code === "SAFETY_DAILY_LIMIT_EXCEEDED") {
          throw new TransferError(
            "TRANSFER_DAILY_LIMIT_EXCEEDED",
            "This payment exceeds your remaining daily limit",
            { cause: error },
          );
        }
        if (code === "SAFETY_ACCOUNT_FROZEN") {
          throw new TransferError("TRANSFER_FORBIDDEN", "This account is frozen", {
            cause: error,
          });
        }
        throw error;
      }
      return await work();
    });
  }

  async function findTransferByIdempotencyKey(idempotencyKey: string): Promise<TransferRow | null> {
    const [row] = await database
      .select()
      .from(transfers)
      .where(eq(transfers.idempotencyKey, idempotencyKey))
      .limit(1);
    return row ?? null;
  }

  async function findTransferById(transferId: string): Promise<TransferRow | null> {
    const [row] = await database
      .select()
      .from(transfers)
      .where(eq(transfers.id, transferId))
      .limit(1);
    return row ?? null;
  }

  /** Hold id for a transfer, derived from its deterministic hold key. */
  async function findTransferHoldId(transferId: string): Promise<string | null> {
    const [hold] = await database
      .select({ id: walletHolds.id })
      .from(walletHolds)
      .where(eq(walletHolds.idempotencyKey, `transfer-hold:${transferId}`))
      .limit(1);
    return hold?.id ?? null;
  }

  async function withHoldId(record: TransferRecord): Promise<SendTransferResult> {
    if (record.status !== "held") return record;
    return { ...record, holdId: await findTransferHoldId(record.id) };
  }

  async function insertTransferRow(input: {
    senderUserId: string;
    recipientUserId: string;
    recipientIdentifier: string | null;
    walletFromId: string;
    walletToId: string;
    currency: string;
    amountMinor: number;
    feeMinor: number;
    netMinor: number;
    note: string | null;
    idempotencyKey: string;
    status: string;
    riskDecision: string | null;
  }): Promise<TransferRow> {
    const [row] = await database
      .insert(transfers)
      .values({
        senderUserId: input.senderUserId,
        recipientUserId: input.recipientUserId,
        recipientIdentifier: input.recipientIdentifier,
        walletFromId: input.walletFromId,
        walletToId: input.walletToId,
        currency: input.currency,
        amountMinor: input.amountMinor,
        feeMinor: input.feeMinor,
        netMinor: input.netMinor,
        status: input.status,
        note: input.note,
        idempotencyKey: input.idempotencyKey,
        riskDecision: input.riskDecision,
      })
      .onConflictDoNothing({ target: transfers.idempotencyKey })
      .returning();
    if (row) return row;
    const existing = await findTransferByIdempotencyKey(input.idempotencyKey);
    if (!existing) {
      throw new TransferError(
        "TRANSFER_PERSISTENCE_FAILED",
        "Transfer idempotency race could not be resolved",
      );
    }
    return existing;
  }

  async function updateTransfer(
    transferId: string,
    patch: Partial<TransferRow>,
  ): Promise<TransferRow> {
    const [row] = await database
      .update(transfers)
      .set({ ...patch, updatedAt: now() })
      .where(eq(transfers.id, transferId))
      .returning();
    if (!row) throw new TransferError("TRANSFER_NOT_FOUND", "Transfer was not found");
    return row;
  }

  interface DriveContext {
    senderWalletId: string;
    recipientWalletId: string;
    recipientCurrency: string;
    isCrossCurrency: boolean;
    feeMinor: number;
    netMinor: number;
  }

  /** Posts the balanced ledger entries for an allowed transfer row. */
  async function postTransferEntries(
    row: TransferRow,
    ctx: DriveContext,
    actorUserId: string,
  ): Promise<string> {
    try {
      if (!ctx.isCrossCurrency) {
        const entries = [
          { walletId: ctx.senderWalletId, amountMinor: -row.amountMinor, currency: row.currency },
          { walletId: ctx.recipientWalletId, amountMinor: row.netMinor, currency: row.currency },
        ];
        if (row.feeMinor > 0) {
          const feeWalletId = await directory.findSystemWalletId("fee_revenue", row.currency);
          if (!feeWalletId) {
            throw new TransferError(
              "TRANSFER_WALLET_NOT_FOUND",
              "Fee revenue wallet was not found",
            );
          }
          entries.push({
            walletId: feeWalletId,
            amountMinor: row.feeMinor,
            currency: row.currency,
          });
        }
        const posted = await ledger.postTransaction({
          kind: "transfer",
          currency: row.currency,
          entries,
          idempotencyKey: `transfer:${row.id}`,
          actorUserId,
          referenceType: "transfer",
          referenceId: row.id,
          meta: { feeMinor: row.feeMinor },
        });
        return posted.id;
      }

      // Cross-currency: debit sender in send currency (fee to fee_revenue,
      // net to clearing), then credit recipient from clearing in the
      // recipient currency at the fixed simulated rate. Each leg balances.
      const convertedNet = convertFxMinor(row.netMinor, row.currency, ctx.recipientCurrency);
      if (convertedNet <= 0) {
        throw new TransferError("TRANSFER_INVALID_AMOUNT", "Converted amount is not positive");
      }
      const feeWalletId = await directory.findSystemWalletId("fee_revenue", row.currency);
      const clearingFromId = await directory.findSystemWalletId("clearing", row.currency);
      const clearingToId = await directory.findSystemWalletId("clearing", ctx.recipientCurrency);
      if (!feeWalletId || !clearingFromId || !clearingToId) {
        throw new TransferError("TRANSFER_WALLET_NOT_FOUND", "System wallet was not found");
      }
      const debitEntries = [
        { walletId: ctx.senderWalletId, amountMinor: -row.amountMinor, currency: row.currency },
        { walletId: clearingFromId, amountMinor: row.netMinor, currency: row.currency },
      ];
      if (row.feeMinor > 0) {
        debitEntries.push({
          walletId: feeWalletId,
          amountMinor: row.feeMinor,
          currency: row.currency,
        });
      }
      const postedDebit = await ledger.postTransaction({
        kind: "transfer",
        currency: row.currency,
        entries: debitEntries,
        idempotencyKey: `transfer:${row.id}`,
        actorUserId,
        referenceType: "transfer",
        referenceId: row.id,
        meta: { feeMinor: row.feeMinor, crossCurrency: true },
      });
      await ledger.postTransaction({
        kind: "transfer_fx",
        currency: ctx.recipientCurrency,
        entries: [
          {
            walletId: clearingToId,
            amountMinor: -convertedNet,
            currency: ctx.recipientCurrency,
          },
          {
            walletId: ctx.recipientWalletId,
            amountMinor: convertedNet,
            currency: ctx.recipientCurrency,
          },
        ],
        idempotencyKey: `transfer-fx:${row.id}`,
        actorUserId,
        referenceType: "transfer",
        referenceId: row.id,
        meta: { convertedFromCurrency: row.currency, convertedNetMinor: convertedNet },
      });
      return postedDebit.id;
    } catch (error) {
      mapLedgerError(error);
      throw error;
    }
  }

  async function completeTransfer(
    row: TransferRow,
    ledgerTransactionId: string,
    actor: TransferActor,
  ): Promise<TransferRow> {
    const completed = await updateTransfer(row.id, {
      status: "completed",
      ledgerTransactionId,
      riskDecision: row.riskDecision ?? "allow",
      completedAt: now(),
    });
    await recordAudit({
      actorUserId: actor.userId,
      action: "transfer.completed",
      entityType: "transfer",
      entityId: row.id,
      currency: row.currency,
      amountMinor: row.amountMinor,
      meta: { recipientUserId: row.recipientUserId, feeMinor: row.feeMinor },
    });
    await notify({
      userId: row.senderUserId,
      kind: "payment.sent",
      title: "Payment sent",
      body: `You sent ${row.amountMinor} ${row.currency} minor units.`,
      href: "/send",
      data: { transferId: row.id, amountMinor: row.amountMinor, currency: row.currency },
    });
    await notify({
      userId: row.recipientUserId,
      kind: "payment.received",
      title: "Payment received",
      body: `You received ${row.netMinor} ${row.currency} minor units.`,
      href: "/send",
      data: { transferId: row.id, amountMinor: row.netMinor, currency: row.currency },
    });
    return completed;
  }

  /** Drives an allowed transfer: escrow hold or immediate posting. */
  async function driveAllowedTransfer(
    row: TransferRow,
    ctx: DriveContext,
    actor: TransferActor,
    escrowHold: boolean,
  ): Promise<SendTransferResult> {
    if (escrowHold) {
      try {
        const hold = await ledger.createHold({
          walletId: ctx.senderWalletId,
          amountMinor: row.amountMinor,
          currency: row.currency,
          reason: "transfer_escrow",
          idempotencyKey: `transfer-hold:${row.id}`,
          actorUserId: actor.userId,
        });
        const held = await updateTransfer(row.id, { status: "held", riskDecision: "allow" });
        await recordAudit({
          actorUserId: actor.userId,
          action: "transfer.held",
          entityType: "transfer",
          entityId: row.id,
          currency: row.currency,
          amountMinor: row.amountMinor,
          meta: { holdId: hold.id, escrow: true },
        });
        const result = await withHoldId(toTransferRecord(held));
        return result;
      } catch (error) {
        await ignoreFailure(row.id);
        mapLedgerError(error);
        throw error;
      }
    }
    let ledgerTransactionId: string;
    try {
      ledgerTransactionId = await withDailyLimit(actor, row.amountMinor, row.currency, () =>
        postTransferEntries(row, ctx, actor.userId),
      );
    } catch (error) {
      await ignoreFailure(row.id);
      mapLedgerError(error);
      throw error;
    }
    const completed = await completeTransfer(row, ledgerTransactionId, actor);
    return toTransferRecord(completed);
  }

  async function ignoreFailure(transferId: string): Promise<void> {
    try {
      await updateTransfer(transferId, { status: "failed" });
    } catch {
      // Best-effort status bookkeeping.
    }
  }

  async function failBlocked(row: TransferRow, actor: TransferActor): Promise<never> {
    await updateTransfer(row.id, { status: "failed", riskDecision: "block" });
    await recordAudit({
      actorUserId: actor.userId,
      action: "transfer.blocked",
      entityType: "transfer",
      entityId: row.id,
      currency: row.currency,
      amountMinor: row.amountMinor,
      meta: { recipientUserId: row.recipientUserId },
    });
    throw new TransferError("TRANSFER_RISK_BLOCKED", "The transfer was blocked by risk policy");
  }

  /**
   * Handles an idempotent replay of an existing transfer row.
   * `resume` re-drives a challenged/failed-transient row when the caller
   * completed step-up or is retrying after insufficient funds.
   */
  async function replayExisting(
    existing: TransferRow,
    actor: TransferActor,
    input: SendTransferInput,
    ctx: DriveContext,
  ): Promise<SendTransferResult> {
    if (existing.senderUserId !== actor.userId) {
      throw new TransferError("TRANSFER_FORBIDDEN", "Transfer belongs to another sender");
    }
    if (existing.status === "completed") {
      return { ...toTransferRecord(existing), challengeRequired: false };
    }
    if (existing.status === "held") {
      return await withHoldId(toTransferRecord(existing));
    }
    if (existing.status === "failed") {
      if (existing.riskDecision === "block") {
        throw new TransferError("TRANSFER_RISK_BLOCKED", "The transfer was blocked by risk policy");
      }
      // Transient failure (e.g. insufficient funds): re-drive with fresh risk.
      return await driveWithRisk(existing, actor, input, ctx);
    }
    // pending (challenge intent, or an interrupted attempt)
    if (existing.riskDecision === "challenge" && !input.stepUpCompleted) {
      return { ...toTransferRecord(existing), challengeRequired: true };
    }
    return await driveWithRisk(existing, actor, input, ctx);
  }

  async function driveWithRisk(
    row: TransferRow,
    actor: TransferActor,
    input: SendTransferInput,
    ctx: DriveContext,
  ): Promise<SendTransferResult> {
    const evaluation = await risk.evaluate({
      action: "transfer",
      actorUserId: actor.userId,
      walletId: ctx.senderWalletId,
      counterpartyUserId: row.recipientUserId,
      currency: row.currency,
      amountMinor: row.amountMinor,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      meta: {
        transferId: row.id,
        feeMinor: row.feeMinor,
        escrowHold: input.escrowHold === true,
        crossCurrency: ctx.isCrossCurrency,
        stepUpCompleted: input.stepUpCompleted === true,
      },
    });
    if (evaluation.decision === "block") {
      await failBlocked(row, actor);
    }
    if (evaluation.decision === "challenge") {
      const challenged = await updateTransfer(row.id, {
        status: "pending",
        riskDecision: "challenge",
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: "transfer.challenged",
        entityType: "transfer",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: { recipientUserId: row.recipientUserId },
      });
      return { ...toTransferRecord(challenged), challengeRequired: true };
    }
    if (evaluation.decision === "hold") {
      // Freeze the sender's funds; the fraud queue (A08) owns release.
      try {
        await ledger.createHold({
          walletId: ctx.senderWalletId,
          amountMinor: row.amountMinor,
          currency: row.currency,
          reason: "risk_hold",
          idempotencyKey: `transfer-hold:${row.id}`,
          actorUserId: actor.userId,
        });
      } catch (error) {
        await ignoreFailure(row.id);
        mapLedgerError(error);
        throw error;
      }
      const held = await updateTransfer(row.id, { status: "held", riskDecision: "hold" });
      await recordAudit({
        actorUserId: actor.userId,
        action: "transfer.held",
        entityType: "transfer",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: { riskHold: true },
      });
      await notify({
        userId: row.senderUserId,
        kind: "payment.held",
        title: "Payment held",
        body: "Your payment is being reviewed and the funds are frozen.",
        href: "/send",
        data: { transferId: row.id },
      });
      return await withHoldId(toTransferRecord(held));
    }
    return await driveAllowedTransfer(row, ctx, actor, input.escrowHold === true);
  }

  async function resolveDriveContext(
    senderUserId: string,
    recipientUserId: string,
    currency: string,
    recipientCurrency: string,
  ): Promise<DriveContext & { senderWallet: string; recipientWallet: string }> {
    const [senderBalance, recipientBalance] = await Promise.all([
      ledger.getBalanceByOwnerCurrency(senderUserId, currency),
      ledger.getBalanceByOwnerCurrency(recipientUserId, recipientCurrency),
    ]);
    if (!senderBalance) {
      throw new TransferError("TRANSFER_WALLET_NOT_FOUND", "Sender wallet was not found");
    }
    if (!recipientBalance) {
      throw new TransferError("TRANSFER_WALLET_NOT_FOUND", "Recipient wallet was not found");
    }
    return {
      senderWalletId: senderBalance.walletId,
      recipientWalletId: recipientBalance.walletId,
      senderWallet: senderBalance.walletId,
      recipientWallet: recipientBalance.walletId,
      recipientCurrency,
      isCrossCurrency: recipientCurrency !== currency,
      feeMinor: 0,
      netMinor: 0,
    };
  }

  async function sendTransfer(
    actor: TransferActor,
    input: SendTransferInput,
  ): Promise<SendTransferResult> {
    return await persist(async () => {
      assertPositiveAmountMinor(input.amountMinor);
      const currency = normalizeCurrencyCode(input.currency);
      const recipientCurrency = input.recipientCurrency
        ? normalizeCurrencyCode(input.recipientCurrency)
        : currency;
      const isCrossCurrency = recipientCurrency !== currency;
      const recipientIdentifier = input.recipientIdentifier.trim();
      if (!recipientIdentifier) {
        throw new TransferError("TRANSFER_INVALID_INPUT", "Recipient identifier is required");
      }
      if (!input.idempotencyKey.trim()) {
        throw new TransferError("TRANSFER_INVALID_INPUT", "Idempotency key is required");
      }
      if (input.escrowHold === true && isCrossCurrency) {
        throw new TransferError(
          "TRANSFER_INVALID_INPUT",
          "Escrow-hold sends are only available in a single currency",
        );
      }

      const existing = await findTransferByIdempotencyKey(input.idempotencyKey);
      const feeQuote = computeTransferFee({
        amountMinor: input.amountMinor,
        currency,
        recipientCurrency,
      });

      if (existing) {
        if (existing.senderUserId !== actor.userId) {
          throw new TransferError("TRANSFER_FORBIDDEN", "Transfer belongs to another sender");
        }
        const ctx = await resolveDriveContext(
          actor.userId,
          existing.recipientUserId,
          currency,
          recipientCurrency,
        );
        ctx.feeMinor = existing.feeMinor;
        ctx.netMinor = existing.netMinor;
        return await replayExisting(existing, actor, input, ctx);
      }

      const recipient = await directory.resolveRecipient(recipientIdentifier, actor.userId);
      if (!recipient) {
        throw new TransferError("TRANSFER_RECIPIENT_NOT_FOUND", "Recipient was not found");
      }
      if (recipient.userId === actor.userId) {
        throw new TransferError("TRANSFER_SELF_TRANSFER", "Cannot send money to yourself");
      }
      if (await directory.isUserBlocked(recipient.userId)) {
        throw new TransferError("TRANSFER_RECIPIENT_BLOCKED", "Recipient cannot receive payments");
      }

      const ctx = await resolveDriveContext(
        actor.userId,
        recipient.userId,
        currency,
        recipientCurrency,
      );
      ctx.feeMinor = feeQuote.feeMinor;
      ctx.netMinor = feeQuote.netMinor;

      const row = await insertTransferRow({
        senderUserId: actor.userId,
        recipientUserId: recipient.userId,
        recipientIdentifier,
        walletFromId: ctx.senderWalletId,
        walletToId: ctx.recipientWalletId,
        currency,
        amountMinor: input.amountMinor,
        feeMinor: feeQuote.feeMinor,
        netMinor: feeQuote.netMinor,
        note: input.note?.trim() ? input.note.trim() : null,
        idempotencyKey: input.idempotencyKey,
        status: "pending",
        riskDecision: null,
      });
      // Lost an insert race: the row now belongs to a concurrent attempt.
      if (row.senderUserId !== actor.userId || row.idempotencyKey !== input.idempotencyKey) {
        return await replayExisting(row, actor, input, ctx);
      }
      if (row.status !== "pending" || row.riskDecision !== null) {
        return await replayExisting(row, actor, input, ctx);
      }
      return await driveWithRisk(row, actor, input, ctx);
    });
  }

  function assertTransferAccess(actor: TransferActor, row: TransferRow): void {
    const isAdmin = actor.role === "admin" || actor.role === "superAdmin";
    if (!isAdmin && row.senderUserId !== actor.userId && row.recipientUserId !== actor.userId) {
      throw new TransferError("TRANSFER_FORBIDDEN", "Transfer belongs to another user");
    }
  }

  async function getTransfer(actor: TransferActor, transferId: string): Promise<TransferRecord> {
    return await persist(async () => {
      const row = await findTransferById(transferId);
      if (!row) throw new TransferError("TRANSFER_NOT_FOUND", "Transfer was not found");
      assertTransferAccess(actor, row);
      return toTransferRecord(row);
    });
  }

  async function listTransfers(
    actor: TransferActor,
    input: {
      direction?: "sent" | "received" | "all";
      currency?: string;
      status?: string;
      limit?: number;
      cursor?: string;
    },
  ): Promise<{ items: TransferRecord[]; nextCursor: string | null }> {
    return await persist(async () => {
      const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
      const direction = input.direction ?? "all";
      const conditions = [];
      if (direction === "sent") conditions.push(eq(transfers.senderUserId, actor.userId));
      else if (direction === "received")
        conditions.push(eq(transfers.recipientUserId, actor.userId));
      else
        conditions.push(
          or(eq(transfers.senderUserId, actor.userId), eq(transfers.recipientUserId, actor.userId)),
        );
      if (input.currency)
        conditions.push(eq(transfers.currency, normalizeCurrencyCode(input.currency)));
      if (input.status) conditions.push(eq(transfers.status, input.status));
      if (input.cursor) {
        const cursorDate = parseCursor(input.cursor);
        if (cursorDate)
          conditions.push(sql`${transfers.createdAt} < ${cursorDate.toISOString()}::timestamptz`);
      }
      const rows = await database
        .select()
        .from(transfers)
        .where(and(...conditions))
        .orderBy(desc(transfers.createdAt), desc(transfers.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      const nextCursor =
        rows.length > limit && page.length > 0
          ? (page[page.length - 1]?.createdAt.toISOString() ?? null)
          : null;
      return { items: page.map(toTransferRecord), nextCursor };
    });
  }

  async function cancelTransfer(actor: TransferActor, transferId: string): Promise<TransferRecord> {
    return await persist(async () => {
      const row = await findTransferById(transferId);
      if (!row) throw new TransferError("TRANSFER_NOT_FOUND", "Transfer was not found");
      if (row.senderUserId !== actor.userId) {
        throw new TransferError("TRANSFER_FORBIDDEN", "Only the sender can cancel a transfer");
      }
      if (row.status === "completed" || row.status === "failed" || row.status === "cancelled") {
        throw new TransferError("TRANSFER_NOT_CANCELLABLE", "Transfer cannot be cancelled");
      }
      if (row.status === "held") {
        const holdId = await findTransferHoldId(row.id);
        if (holdId) {
          try {
            await ledger.releaseHold(holdId, actor.userId);
          } catch (error) {
            mapLedgerError(error);
            throw error;
          }
        }
      }
      const cancelled = await updateTransfer(row.id, { status: "cancelled" });
      await recordAudit({
        actorUserId: actor.userId,
        action: "transfer.cancelled",
        entityType: "transfer",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: { recipientUserId: row.recipientUserId },
      });
      await notify({
        userId: row.recipientUserId,
        kind: "payment.cancelled",
        title: "Payment cancelled",
        body: "A payment you were expecting was cancelled.",
        href: "/send",
        data: { transferId: row.id },
      });
      return toTransferRecord(cancelled);
    });
  }

  /**
   * Recipient confirms receipt of an escrow-held transfer: the held funds
   * are captured to the recipient wallet (release-on-confirm).
   */
  async function confirmTransfer(
    actor: TransferActor,
    transferId: string,
  ): Promise<TransferRecord> {
    return await persist(async () => {
      const row = await findTransferById(transferId);
      if (!row) throw new TransferError("TRANSFER_NOT_FOUND", "Transfer was not found");
      if (row.recipientUserId !== actor.userId) {
        throw new TransferError(
          "TRANSFER_FORBIDDEN",
          "Only the recipient can confirm an escrow transfer",
        );
      }
      if (row.status !== "held") {
        throw new TransferError(
          "TRANSFER_NOT_CONFIRMABLE",
          "Only a held escrow transfer can be confirmed",
        );
      }
      const holdId = await findTransferHoldId(row.id);
      if (!holdId) {
        throw new TransferError("TRANSFER_NOT_CONFIRMABLE", "Escrow hold was not found");
      }
      const recipientBalance = await ledger.getBalanceByOwnerCurrency(
        row.recipientUserId,
        row.currency,
      );
      if (!recipientBalance) {
        throw new TransferError("TRANSFER_WALLET_NOT_FOUND", "Recipient wallet was not found");
      }
      let captured;
      try {
        captured = await ledger.captureHold({
          holdId,
          destinationWalletId: recipientBalance.walletId,
          idempotencyKey: `transfer-capture:${row.id}`,
          actorUserId: actor.userId,
        });
      } catch (error) {
        mapLedgerError(error);
        throw error;
      }
      const completed = await updateTransfer(row.id, {
        status: "completed",
        ledgerTransactionId: captured.ledgerTransactionId ?? row.ledgerTransactionId,
        completedAt: now(),
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: "transfer.confirmed",
        entityType: "transfer",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: { holdId },
      });
      await notify({
        userId: row.senderUserId,
        kind: "payment.sent",
        title: "Payment confirmed",
        body: "The recipient confirmed receipt of your held payment.",
        href: "/send",
        data: { transferId: row.id, amountMinor: row.amountMinor, currency: row.currency },
      });
      return toTransferRecord(completed);
    });
  }

  // ---- Money requests ----------------------------------------------------

  async function findPaymentRequestById(requestId: string): Promise<PaymentRequestRow | null> {
    const [row] = await database
      .select()
      .from(paymentRequests)
      .where(eq(paymentRequests.id, requestId))
      .limit(1);
    return row ?? null;
  }

  async function findPaymentRequestByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<PaymentRequestRow | null> {
    const [row] = await database
      .select()
      .from(paymentRequests)
      .where(eq(paymentRequests.idempotencyKey, idempotencyKey))
      .limit(1);
    return row ?? null;
  }

  /** Lazily expires a pending request past its deadline. */
  async function expireIfNeeded(row: PaymentRequestRow): Promise<PaymentRequestRow> {
    if (row.status !== "pending" || !row.expiresAt || row.expiresAt > now()) return row;
    const [updated] = await database
      .update(paymentRequests)
      .set({ status: "expired" })
      .where(and(eq(paymentRequests.id, row.id), eq(paymentRequests.status, "pending")))
      .returning();
    if (!updated) return row;
    await recordAudit({
      actorUserId: row.requesterUserId,
      action: "payment_request.expired",
      entityType: "payment_request",
      entityId: row.id,
      currency: row.currency,
      amountMinor: row.amountMinor,
      meta: {},
    });
    return updated;
  }

  async function createPaymentRequest(
    actor: TransferActor,
    input: CreatePaymentRequestInput,
  ): Promise<PaymentRequestRecord> {
    return await persist(async () => {
      assertPositiveAmountMinor(input.amountMinor);
      const currency = normalizeCurrencyCode(input.currency);
      if (input.idempotencyKey?.trim()) {
        const existing = await findPaymentRequestByIdempotencyKey(input.idempotencyKey);
        if (existing) {
          if (existing.requesterUserId !== actor.userId) {
            throw new TransferError("TRANSFER_FORBIDDEN", "Request belongs to another user");
          }
          return toPaymentRequestRecord(await expireIfNeeded(existing));
        }
      }
      let payerUserId: string | null = null;
      const payerIdentifier = input.payerIdentifier?.trim() ? input.payerIdentifier.trim() : null;
      if (payerIdentifier) {
        const payer = await directory.resolveRecipient(payerIdentifier, actor.userId);
        if (payer) {
          if (payer.userId === actor.userId) {
            throw new TransferError("TRANSFER_SELF_REQUEST", "Cannot request money from yourself");
          }
          payerUserId = payer.userId;
        }
      }
      const expiresAt =
        input.expiresAt ??
        new Date(now().getTime() + PAYMENT_REQUEST_DEFAULT_EXPIRY_DAYS * 24 * 60 * 60 * 1000);
      const [row] = await database
        .insert(paymentRequests)
        .values({
          requesterUserId: actor.userId,
          payerUserId,
          payerIdentifier,
          currency,
          amountMinor: input.amountMinor,
          feeMinor: 0,
          note: input.note?.trim() ? input.note.trim() : null,
          status: "pending",
          expiresAt,
          idempotencyKey: input.idempotencyKey?.trim() ? input.idempotencyKey.trim() : null,
        })
        .onConflictDoNothing({ target: paymentRequests.idempotencyKey })
        .returning();
      const created =
        row ??
        (input.idempotencyKey
          ? await findPaymentRequestByIdempotencyKey(input.idempotencyKey)
          : null);
      if (!created) {
        throw new TransferError(
          "TRANSFER_PERSISTENCE_FAILED",
          "Payment request could not be created",
        );
      }
      await recordAudit({
        actorUserId: actor.userId,
        action: "payment_request.created",
        entityType: "payment_request",
        entityId: created.id,
        currency,
        amountMinor: input.amountMinor,
        meta: { payerUserId },
      });
      if (payerUserId) {
        await notify({
          userId: payerUserId,
          kind: "payment_request.created",
          title: "Money requested",
          body: `You were asked for ${input.amountMinor} ${currency} minor units.`,
          href: `/request/${created.id}`,
          data: { requestId: created.id, amountMinor: input.amountMinor, currency },
        });
      }
      return toPaymentRequestRecord(created);
    });
  }

  function parseCursor(cursor: string): Date | null {
    const date = new Date(cursor);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  async function listPaymentRequests(
    actor: TransferActor,
    input: {
      role?: "requester" | "payer" | "all";
      status?: string;
      limit?: number;
      cursor?: string;
    },
  ): Promise<{ items: PaymentRequestRecord[]; nextCursor: string | null }> {
    return await persist(async () => {
      const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
      const role = input.role ?? "all";
      const conditions = [];
      if (role === "requester") conditions.push(eq(paymentRequests.requesterUserId, actor.userId));
      else if (role === "payer") conditions.push(eq(paymentRequests.payerUserId, actor.userId));
      else
        conditions.push(
          or(
            eq(paymentRequests.requesterUserId, actor.userId),
            eq(paymentRequests.payerUserId, actor.userId),
          ),
        );
      if (input.status) conditions.push(eq(paymentRequests.status, input.status));
      if (input.cursor) {
        const cursorDate = parseCursor(input.cursor);
        if (cursorDate)
          conditions.push(
            sql`${paymentRequests.createdAt} < ${cursorDate.toISOString()}::timestamptz`,
          );
      }
      const rows = await database
        .select()
        .from(paymentRequests)
        .where(and(...conditions))
        .orderBy(desc(paymentRequests.createdAt), desc(paymentRequests.id))
        .limit(limit + 1);
      const pageRows = rows.slice(0, limit);
      const items: PaymentRequestRecord[] = [];
      for (const row of pageRows) {
        items.push(toPaymentRequestRecord(await expireIfNeeded(row)));
      }
      const nextCursor =
        rows.length > limit && pageRows.length > 0
          ? (pageRows[pageRows.length - 1]?.createdAt.toISOString() ?? null)
          : null;
      return { items, nextCursor };
    });
  }

  async function isRequestParty(actor: TransferActor, row: PaymentRequestRow): Promise<boolean> {
    if (actor.role === "admin" || actor.role === "superAdmin") return true;
    if (row.requesterUserId === actor.userId || row.payerUserId === actor.userId) return true;
    // Open token links (no designated payer) are viewable by any
    // authenticated holder of the link; a designated payer identifier
    // resolving to the caller also counts.
    if (row.payerUserId === null && row.payerIdentifier === null) return true;
    if (row.payerIdentifier) {
      const resolved = await directory.resolveRecipient(row.payerIdentifier, actor.userId);
      return resolved?.userId === actor.userId;
    }
    return false;
  }

  async function getPaymentRequest(
    actor: TransferActor,
    requestId: string,
  ): Promise<PaymentRequestRecord> {
    return await persist(async () => {
      const found = await findPaymentRequestById(requestId);
      if (!found)
        throw new TransferError("TRANSFER_REQUEST_NOT_FOUND", "Payment request was not found");
      const row = await expireIfNeeded(found);
      if (!(await isRequestParty(actor, row))) {
        throw new TransferError("TRANSFER_FORBIDDEN", "Payment request belongs to another user");
      }
      return toPaymentRequestRecord(row);
    });
  }

  async function payPaymentRequest(
    actor: TransferActor,
    input: PayPaymentRequestInput,
  ): Promise<PayPaymentRequestResult> {
    return await persist(async () => {
      const found = await findPaymentRequestById(input.requestId);
      if (!found)
        throw new TransferError("TRANSFER_REQUEST_NOT_FOUND", "Payment request was not found");
      const request = await expireIfNeeded(found);
      if (request.status === "paid" && request.paidTransferId) {
        const paidTransfer = await findTransferById(request.paidTransferId);
        if (paidTransfer && paidTransfer.idempotencyKey === input.idempotencyKey) {
          return {
            request: toPaymentRequestRecord(request),
            transferId: request.paidTransferId,
          };
        }
        throw new TransferError(
          "TRANSFER_REQUEST_ALREADY_PAID",
          "Payment request was already paid",
        );
      }
      if (request.status === "expired") {
        throw new TransferError("TRANSFER_REQUEST_EXPIRED", "Payment request has expired");
      }
      if (request.status !== "pending") {
        throw new TransferError(
          "TRANSFER_REQUEST_NOT_PAYABLE",
          "Payment request cannot be paid in its current state",
        );
      }
      if (actor.userId === request.requesterUserId) {
        throw new TransferError("TRANSFER_SELF_TRANSFER", "Cannot pay your own money request");
      }
      if (request.payerUserId && request.payerUserId !== actor.userId) {
        throw new TransferError(
          "TRANSFER_FORBIDDEN",
          "Only the designated payer can pay this request",
        );
      }
      if (request.payerUserId === null && request.payerIdentifier) {
        const resolved = await directory.resolveRecipient(request.payerIdentifier, actor.userId);
        if (resolved && resolved.userId !== actor.userId) {
          throw new TransferError(
            "TRANSFER_FORBIDDEN",
            "Only the designated payer can pay this request",
          );
        }
      }
      if (await directory.isUserBlocked(request.requesterUserId)) {
        throw new TransferError("TRANSFER_RECIPIENT_BLOCKED", "Recipient cannot receive payments");
      }

      // Idempotent replay of an in-flight payment attempt for this request.
      const existingTransfer = await findTransferByIdempotencyKey(input.idempotencyKey);
      if (existingTransfer) {
        if (existingTransfer.senderUserId !== actor.userId) {
          throw new TransferError("TRANSFER_FORBIDDEN", "Payment belongs to another user");
        }
        if (existingTransfer.status === "completed") {
          return await finalizePaidRequest(request, existingTransfer, actor);
        }
        if (existingTransfer.status === "held") {
          throw new TransferError(
            "TRANSFER_PAYMENT_HELD",
            "Payment is held for review; funds are frozen",
          );
        }
        if (existingTransfer.status === "failed" && existingTransfer.riskDecision === "block") {
          throw new TransferError(
            "TRANSFER_RISK_BLOCKED",
            "The payment was blocked by risk policy",
          );
        }
        if (
          existingTransfer.status === "pending" &&
          existingTransfer.riskDecision === "challenge" &&
          !input.stepUpCompleted
        ) {
          throw new TransferError(
            "TRANSFER_CHALLENGE_REQUIRED",
            "Verification is required before this payment can complete",
          );
        }
        if (existingTransfer.status === "cancelled") {
          throw new TransferError(
            "TRANSFER_REQUEST_NOT_PAYABLE",
            "Payment request cannot be paid in its current state",
          );
        }
        return await driveRequestPayment(existingTransfer, request, actor, input);
      }

      const [senderBalance, recipientBalance] = await Promise.all([
        ledger.getBalanceByOwnerCurrency(actor.userId, request.currency),
        ledger.getBalanceByOwnerCurrency(request.requesterUserId, request.currency),
      ]);
      if (!senderBalance || !recipientBalance) {
        throw new TransferError("TRANSFER_WALLET_NOT_FOUND", "Wallet was not found");
      }
      const row = await insertTransferRow({
        senderUserId: actor.userId,
        recipientUserId: request.requesterUserId,
        recipientIdentifier: null,
        walletFromId: senderBalance.walletId,
        walletToId: recipientBalance.walletId,
        currency: request.currency,
        amountMinor: request.amountMinor,
        feeMinor: request.feeMinor,
        netMinor: request.amountMinor - request.feeMinor,
        note: request.note,
        idempotencyKey: input.idempotencyKey,
        status: "pending",
        riskDecision: null,
      });
      if (row.idempotencyKey !== input.idempotencyKey || row.senderUserId !== actor.userId) {
        throw new TransferError("TRANSFER_FORBIDDEN", "Payment belongs to another user");
      }
      if (row.status === "completed") {
        return await finalizePaidRequest(request, row, actor);
      }
      return await driveRequestPayment(row, request, actor, input);
    });
  }

  /** Claims the request (pending -> paid) once its transfer completed. */
  async function finalizePaidRequest(
    request: PaymentRequestRow,
    transfer: TransferRow,
    actor: TransferActor,
  ): Promise<PayPaymentRequestResult> {
    const [claimed] = await database
      .update(paymentRequests)
      .set({
        status: "paid",
        paidTransferId: transfer.id,
        payerUserId: request.payerUserId ?? actor.userId,
      })
      .where(
        and(
          eq(paymentRequests.id, request.id),
          sql`${paymentRequests.status} in ('pending', 'paid')`,
        ),
      )
      .returning();
    const finalRow = claimed ?? (await findPaymentRequestById(request.id));
    if (!finalRow) {
      throw new TransferError("TRANSFER_REQUEST_NOT_FOUND", "Payment request was not found");
    }
    if (finalRow.status === "paid" && finalRow.paidTransferId === transfer.id) {
      // Audit/notify only on the pending -> paid transition, not on replays.
      if (request.status !== "pending") {
        return { request: toPaymentRequestRecord(finalRow), transferId: transfer.id };
      }
      await recordAudit({
        actorUserId: actor.userId,
        action: "payment_request.paid",
        entityType: "payment_request",
        entityId: finalRow.id,
        currency: finalRow.currency,
        amountMinor: finalRow.amountMinor,
        meta: { transferId: transfer.id, requesterUserId: finalRow.requesterUserId },
      });
      await notify({
        userId: finalRow.requesterUserId,
        kind: "payment_request.paid",
        title: "Request paid",
        body: `Your money request was paid: ${finalRow.amountMinor} ${finalRow.currency} minor units.`,
        href: `/request/${finalRow.id}`,
        data: { requestId: finalRow.id, transferId: transfer.id },
      });
      return { request: toPaymentRequestRecord(finalRow), transferId: transfer.id };
    }
    throw new TransferError("TRANSFER_REQUEST_ALREADY_PAID", "Payment request was already paid");
  }

  async function driveRequestPayment(
    row: TransferRow,
    request: PaymentRequestRow,
    actor: TransferActor,
    input: PayPaymentRequestInput,
  ): Promise<PayPaymentRequestResult> {
    const evaluation = await risk.evaluate({
      action: "transfer",
      actorUserId: actor.userId,
      walletId: row.walletFromId,
      counterpartyUserId: row.recipientUserId,
      currency: row.currency,
      amountMinor: row.amountMinor,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      meta: {
        transferId: row.id,
        paymentRequestId: request.id,
        stepUpCompleted: input.stepUpCompleted === true,
      },
    });
    if (evaluation.decision === "block") {
      await updateTransfer(row.id, { status: "failed", riskDecision: "block" });
      throw new TransferError("TRANSFER_RISK_BLOCKED", "The payment was blocked by risk policy");
    }
    if (evaluation.decision === "challenge") {
      await updateTransfer(row.id, { status: "pending", riskDecision: "challenge" });
      throw new TransferError(
        "TRANSFER_CHALLENGE_REQUIRED",
        "Verification is required before this payment can complete",
      );
    }
    if (evaluation.decision === "hold") {
      if (!row.walletFromId) {
        throw new TransferError("TRANSFER_WALLET_NOT_FOUND", "Wallet was not found");
      }
      try {
        await ledger.createHold({
          walletId: row.walletFromId,
          amountMinor: row.amountMinor,
          currency: row.currency,
          reason: "risk_hold",
          idempotencyKey: `transfer-hold:${row.id}`,
          actorUserId: actor.userId,
        });
      } catch (error) {
        await ignoreFailure(row.id);
        mapLedgerError(error);
        throw error;
      }
      await updateTransfer(row.id, { status: "held", riskDecision: "hold" });
      throw new TransferError(
        "TRANSFER_PAYMENT_HELD",
        "Payment is held for review; funds are frozen",
      );
    }
    // allow: claim the request first so a concurrent payer cannot double-pay.
    const [claimed] = await database
      .update(paymentRequests)
      .set({ status: "paid", payerUserId: request.payerUserId ?? actor.userId })
      .where(and(eq(paymentRequests.id, request.id), eq(paymentRequests.status, "pending")))
      .returning();
    if (!claimed) {
      const current = await findPaymentRequestById(request.id);
      if (current?.status === "paid") {
        throw new TransferError(
          "TRANSFER_REQUEST_ALREADY_PAID",
          "Payment request was already paid",
        );
      }
      const fresh = current ? await expireIfNeeded(current) : null;
      if (fresh?.status === "expired") {
        throw new TransferError("TRANSFER_REQUEST_EXPIRED", "Payment request has expired");
      }
      throw new TransferError(
        "TRANSFER_REQUEST_NOT_PAYABLE",
        "Payment request cannot be paid in its current state",
      );
    }
    let ledgerTransactionId: string;
    try {
      if (!row.walletFromId || !row.walletToId) {
        throw new TransferError("TRANSFER_WALLET_NOT_FOUND", "Wallet was not found");
      }
      const posted = await withDailyLimit(actor, row.amountMinor, row.currency, () =>
        ledger.postTransaction({
          kind: "transfer",
          currency: row.currency,
          entries: [
            { walletId: row.walletFromId!, amountMinor: -row.amountMinor, currency: row.currency },
            { walletId: row.walletToId!, amountMinor: row.netMinor, currency: row.currency },
          ],
          idempotencyKey: `transfer:${row.id}`,
          actorUserId: actor.userId,
          referenceType: "transfer",
          referenceId: row.id,
          meta: { feeMinor: row.feeMinor, paymentRequestId: request.id },
        }),
      );
      ledgerTransactionId = posted.id;
    } catch (error) {
      // Release the claim so the payer can retry after fixing the cause
      // (e.g. insufficient funds).
      await database
        .update(paymentRequests)
        .set({ status: "pending", payerUserId: request.payerUserId })
        .where(eq(paymentRequests.id, request.id));
      await ignoreFailure(row.id);
      mapLedgerError(error);
      throw error;
    }
    const completed = await updateTransfer(row.id, {
      status: "completed",
      ledgerTransactionId,
      riskDecision: "allow",
      completedAt: now(),
    });
    await recordAudit({
      actorUserId: actor.userId,
      action: "transfer.completed",
      entityType: "transfer",
      entityId: row.id,
      currency: row.currency,
      amountMinor: row.amountMinor,
      meta: { recipientUserId: row.recipientUserId, paymentRequestId: request.id },
    });
    await notify({
      userId: row.senderUserId,
      kind: "payment.sent",
      title: "Payment sent",
      body: `You sent ${row.amountMinor} ${row.currency} minor units.`,
      href: "/request",
      data: { transferId: row.id, requestId: request.id },
    });
    await notify({
      userId: row.recipientUserId,
      kind: "payment.received",
      title: "Payment received",
      body: `You received ${row.netMinor} ${row.currency} minor units.`,
      href: "/request",
      data: { transferId: row.id, requestId: request.id },
    });
    const [paidRequest] = await database
      .update(paymentRequests)
      .set({ paidTransferId: completed.id })
      .where(eq(paymentRequests.id, request.id))
      .returning();
    const finalRequest = paidRequest ?? claimed;
    await recordAudit({
      actorUserId: actor.userId,
      action: "payment_request.paid",
      entityType: "payment_request",
      entityId: request.id,
      currency: request.currency,
      amountMinor: request.amountMinor,
      meta: { transferId: completed.id },
    });
    await notify({
      userId: request.requesterUserId,
      kind: "payment_request.paid",
      title: "Request paid",
      body: `Your money request was paid: ${request.amountMinor} ${request.currency} minor units.`,
      href: `/request/${request.id}`,
      data: { requestId: request.id, transferId: completed.id },
    });
    return { request: toPaymentRequestRecord(finalRequest), transferId: completed.id };
  }

  async function declinePaymentRequest(
    actor: TransferActor,
    input: { requestId: string; reason?: string },
  ): Promise<PaymentRequestRecord> {
    return await persist(async () => {
      const found = await findPaymentRequestById(input.requestId);
      if (!found)
        throw new TransferError("TRANSFER_REQUEST_NOT_FOUND", "Payment request was not found");
      const request = await expireIfNeeded(found);
      if (request.status === "expired") {
        throw new TransferError("TRANSFER_REQUEST_EXPIRED", "Payment request has expired");
      }
      if (request.status !== "pending") {
        throw new TransferError(
          "TRANSFER_REQUEST_NOT_PAYABLE",
          "Payment request cannot be declined in its current state",
        );
      }
      if (actor.userId === request.requesterUserId) {
        throw new TransferError(
          "TRANSFER_FORBIDDEN",
          "The requester cannot decline their own request",
        );
      }
      if (request.payerUserId && request.payerUserId !== actor.userId) {
        throw new TransferError(
          "TRANSFER_FORBIDDEN",
          "Only the designated payer can decline this request",
        );
      }
      const [updated] = await database
        .update(paymentRequests)
        .set({
          status: "declined",
          payerUserId: request.payerUserId ?? actor.userId,
        })
        .where(and(eq(paymentRequests.id, request.id), eq(paymentRequests.status, "pending")))
        .returning();
      if (!updated) {
        throw new TransferError(
          "TRANSFER_REQUEST_NOT_PAYABLE",
          "Payment request cannot be declined in its current state",
        );
      }
      await recordAudit({
        actorUserId: actor.userId,
        action: "payment_request.declined",
        entityType: "payment_request",
        entityId: request.id,
        currency: request.currency,
        amountMinor: request.amountMinor,
        meta: { reason: input.reason ?? null },
      });
      await notify({
        userId: request.requesterUserId,
        kind: "payment_request.declined",
        title: "Request declined",
        body: "Your money request was declined.",
        href: `/request/${request.id}`,
        data: { requestId: request.id },
      });
      return toPaymentRequestRecord(updated);
    });
  }

  async function cancelPaymentRequest(
    actor: TransferActor,
    requestId: string,
  ): Promise<PaymentRequestRecord> {
    return await persist(async () => {
      const found = await findPaymentRequestById(requestId);
      if (!found)
        throw new TransferError("TRANSFER_REQUEST_NOT_FOUND", "Payment request was not found");
      const request = await expireIfNeeded(found);
      if (request.requesterUserId !== actor.userId) {
        throw new TransferError("TRANSFER_FORBIDDEN", "Only the requester can cancel this request");
      }
      if (request.status !== "pending") {
        throw new TransferError(
          "TRANSFER_REQUEST_NOT_PAYABLE",
          "Payment request cannot be cancelled in its current state",
        );
      }
      const [updated] = await database
        .update(paymentRequests)
        .set({ status: "cancelled" })
        .where(and(eq(paymentRequests.id, request.id), eq(paymentRequests.status, "pending")))
        .returning();
      if (!updated) {
        throw new TransferError(
          "TRANSFER_REQUEST_NOT_PAYABLE",
          "Payment request cannot be cancelled in its current state",
        );
      }
      await recordAudit({
        actorUserId: actor.userId,
        action: "payment_request.cancelled",
        entityType: "payment_request",
        entityId: request.id,
        currency: request.currency,
        amountMinor: request.amountMinor,
        meta: {},
      });
      if (updated.payerUserId) {
        await notify({
          userId: updated.payerUserId,
          kind: "payment_request.cancelled",
          title: "Request cancelled",
          body: "A money request addressed to you was cancelled.",
          href: "/request",
          data: { requestId: request.id },
        });
      }
      return toPaymentRequestRecord(updated);
    });
  }

  return {
    sendTransfer,
    getTransfer,
    listTransfers,
    cancelTransfer,
    confirmTransfer,
    createPaymentRequest,
    listPaymentRequests,
    getPaymentRequest,
    payPaymentRequest,
    declinePaymentRequest,
    cancelPaymentRequest,
  };
}

export type TransfersService = ReturnType<typeof createTransfersService>;

/**
 * Request-scoped composition: real ledger + audit, the shared risk port
 * (A08 swaps the allow-all stub behind `createRiskPortForRequest`), the
 * Drizzle directory, and the existing notifications service.
 */
export function createTransfersServiceForRequest(): TransfersService {
  const ledger = createLedgerServiceForRequest() as unknown as TransferLedgerPort;
  return createTransfersService({
    ledger,
    risk: createRiskPortForRequest(),
    audit: ledger,
    directory: createDrizzleTransferDirectory(),
    notifier: createTransferNotifier(),
    safety: createSafetyService(),
  });
}
