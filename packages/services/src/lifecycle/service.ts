import "server-only";

import { and, asc, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import {
  checkoutSessions,
  db as defaultDb,
  invoices,
  merchants,
  recurringPayments,
  refunds,
  transfers,
  walletHolds,
} from "@repo/database";
import { createLedgerService, isLedgerError, type AuditPort, type RiskPort } from "../ledger/index";
import { createRiskPortForRequest } from "../application/composition/ledger";
import { createDrizzleLifecycleDirectory, createLifecycleNotifier } from "./adapters";
import type {
  ApproveRefundInput,
  CreateRecurringInput,
  DueRecurringResult,
  EscrowSweepResult,
  LifecycleActor,
  RecurringRecord,
  RecurringRunRecord,
  RecurringRunResult,
  RefundRecord,
  RejectRefundInput,
  RequestRefundInput,
} from "./contracts";
import { LifecycleError, isLifecycleError } from "./errors";
import type {
  LifecycleDirectoryPort,
  LifecycleLedgerPort,
  LifecycleNotifierPort,
  MerchantSnapshot,
} from "./ports";
import {
  ESCROW_RELEASE_TIMEOUT_MS,
  advanceCadence,
  assertPositiveAmountMinor,
  computeMerchantFeeMinor,
  computeProRataFeeReversal,
  normalizeCurrencyCode,
  type RecurringInterval,
} from "./pure";

type Database = typeof defaultDb;
type RefundRow = typeof refunds.$inferSelect;
type RecurringRow = typeof recurringPayments.$inferSelect;
type TransferRow = typeof transfers.$inferSelect;

export interface LifecycleServiceDependencies {
  database?: Database;
  ledger?: LifecycleLedgerPort;
  risk?: RiskPort;
  audit?: AuditPort;
  directory?: LifecycleDirectoryPort;
  notifier?: LifecycleNotifierPort;
  now?: () => Date;
}

const CONSUMING_REFUND_STATUSES = ["requested", "approved", "completed"] as const;
const COMPLETED_REFUND_STATUSES = ["approved", "completed"] as const;
const MAX_RUNS_KEPT = 50;

function isAdmin(actor: LifecycleActor): boolean {
  return actor.role === "admin" || actor.role === "superAdmin";
}

function toRefundRecord(row: RefundRow): RefundRecord {
  return {
    id: row.id,
    transferId: row.transferId,
    checkoutSessionId: row.checkoutSessionId,
    invoiceId: row.invoiceId,
    merchantId: row.merchantId,
    requesterUserId: row.requesterUserId,
    currency: row.currency,
    amountMinor: row.amountMinor,
    feeReversalMinor: row.feeReversalMinor,
    status: row.status,
    reason: row.reason,
    ledgerTransactionId: row.ledgerTransactionId,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

function parseRuns(meta: unknown): RecurringRunRecord[] {
  if (typeof meta !== "object" || meta === null) return [];
  const runs = (meta as { runs?: unknown }).runs;
  if (!Array.isArray(runs)) return [];
  const out: RecurringRunRecord[] = [];
  for (const entry of runs) {
    if (typeof entry !== "object" || entry === null) continue;
    const r = entry as Record<string, unknown>;
    if (typeof r.scheduledFor !== "string") continue;
    out.push({
      id: typeof r.id === "string" ? r.id : null,
      transferId: typeof r.transferId === "string" ? r.transferId : null,
      recurringId: typeof r.recurringId === "string" ? r.recurringId : "",
      scheduledFor: r.scheduledFor,
      status: typeof r.status === "string" ? r.status : "unknown",
      amountMinor: typeof r.amountMinor === "number" ? r.amountMinor : 0,
      feeMinor: typeof r.feeMinor === "number" ? r.feeMinor : 0,
      netMinor: typeof r.netMinor === "number" ? r.netMinor : 0,
      ledgerTransactionId: typeof r.ledgerTransactionId === "string" ? r.ledgerTransactionId : null,
      reason: typeof r.reason === "string" ? r.reason : null,
      at: typeof r.at === "string" ? r.at : r.scheduledFor,
    });
  }
  return out;
}

function toRecurringRecord(row: RecurringRow): RecurringRecord {
  return {
    id: row.id,
    payerUserId: row.payerUserId,
    merchantId: row.merchantId,
    productId: row.productId,
    currency: row.currency,
    amountMinor: row.amountMinor,
    feeMinor: row.feeMinor,
    interval: row.interval,
    status: row.status,
    nextRunAt: row.nextRunAt,
    lastRunAt: row.lastRunAt,
    endAt: row.endAt,
    createdAt: row.createdAt,
    runs: parseRuns(row.meta),
  };
}

interface ResolvedPayment {
  kind: "transfer" | "checkout" | "invoice";
  id: string;
  originalAmountMinor: number;
  originalFeeMinor: number;
  currency: string;
  /** Original payer (the only user who may request a refund). */
  payerUserId: string;
  /** User whose wallet is debited by the refund (recipient / merchant owner). */
  refundPayerUserId: string;
  merchantId: string | null;
}

export function createLifecycleService(deps: LifecycleServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const ledger: LifecycleLedgerPort = deps.ledger ?? createLedgerService();
  const risk: RiskPort = deps.risk ?? createRiskPortForRequest();
  const audit: AuditPort = deps.audit ?? ledger;
  const directory: LifecycleDirectoryPort =
    deps.directory ?? createDrizzleLifecycleDirectory(database);
  const notifier: LifecycleNotifierPort = deps.notifier ?? createLifecycleNotifier();
  const now = deps.now ?? (() => new Date());

  async function notify(
    input: Parameters<LifecycleNotifierPort["publishToUser"]>[0],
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
      // Domain audit is best-effort with a custom AuditPort; the ledger
      // posts its own audit rows inside each money-moving transaction.
    }
  }

  async function persist<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isLifecycleError(error) || isLedgerError(error)) throw error;
      throw new LifecycleError(
        "LIFECYCLE_PERSISTENCE_FAILED",
        "The lifecycle operation could not be committed",
        { cause: error },
      );
    }
  }

  function mapLedgerError(error: unknown): never {
    if (isLifecycleError(error)) throw error;
    if (isLedgerError(error)) {
      if (error.code === "LEDGER_INSUFFICIENT_FUNDS") {
        throw new LifecycleError("REFUND_INSUFFICIENT_FUNDS", "Insufficient available balance", {
          cause: error,
        });
      }
      if (error.code === "LEDGER_WALLET_NOT_FOUND") {
        throw new LifecycleError("REFUND_WALLET_NOT_FOUND", "Wallet was not found", {
          cause: error,
        });
      }
    }
    throw error;
  }

  // ---- Refunds ------------------------------------------------------------

  async function findRefundByIdempotencyKey(key: string): Promise<RefundRow | null> {
    const [row] = await database
      .select()
      .from(refunds)
      .where(eq(refunds.idempotencyKey, key))
      .limit(1);
    return row ?? null;
  }

  async function findRefundById(refundId: string): Promise<RefundRow | null> {
    const [row] = await database.select().from(refunds).where(eq(refunds.id, refundId)).limit(1);
    return row ?? null;
  }

  async function updateRefund(refundId: string, patch: Partial<RefundRow>): Promise<RefundRow> {
    const [row] = await database
      .update(refunds)
      .set({ ...patch, updatedAt: now() })
      .where(eq(refunds.id, refundId))
      .returning();
    if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Refund was not found");
    return row;
  }

  async function resolveMerchantWalletId(
    merchant: MerchantSnapshot,
    currency: string,
  ): Promise<string | null> {
    if (merchant.payoutWalletId) return merchant.payoutWalletId;
    const balance = await ledger.getBalanceByOwnerCurrency(merchant.ownerUserId, currency);
    return balance?.walletId ?? null;
  }

  async function resolvePayment(input: {
    transferId?: string;
    checkoutSessionId?: string;
    invoiceId?: string;
  }): Promise<ResolvedPayment> {
    const targets = [input.transferId, input.checkoutSessionId, input.invoiceId].filter(Boolean);
    if (targets.length !== 1) {
      throw new LifecycleError(
        "LIFECYCLE_INVALID_INPUT",
        "Exactly one of transferId, checkoutSessionId or invoiceId is required",
      );
    }
    if (input.transferId) {
      const [row] = await database
        .select()
        .from(transfers)
        .where(eq(transfers.id, input.transferId))
        .limit(1);
      if (!row) {
        throw new LifecycleError("REFUND_PAYMENT_NOT_FOUND", "Transfer was not found");
      }
      if (row.status !== "completed") {
        throw new LifecycleError(
          "REFUND_PAYMENT_NOT_ELIGIBLE",
          "Only a completed payment can be refunded",
        );
      }
      return {
        kind: "transfer",
        id: row.id,
        originalAmountMinor: row.amountMinor,
        originalFeeMinor: row.feeMinor,
        currency: row.currency,
        payerUserId: row.senderUserId,
        refundPayerUserId: row.recipientUserId,
        merchantId: null,
      };
    }
    if (input.checkoutSessionId) {
      const [row] = await database
        .select()
        .from(checkoutSessions)
        .where(eq(checkoutSessions.id, input.checkoutSessionId))
        .limit(1);
      if (!row) {
        throw new LifecycleError("REFUND_PAYMENT_NOT_FOUND", "Checkout session was not found");
      }
      if (row.status !== "completed" && row.status !== "paid") {
        throw new LifecycleError(
          "REFUND_PAYMENT_NOT_ELIGIBLE",
          "Only a completed checkout can be refunded",
        );
      }
      if (!row.payerUserId) {
        throw new LifecycleError(
          "REFUND_PAYMENT_NOT_ELIGIBLE",
          "Checkout session has no TrustPay payer",
        );
      }
      const merchant = await directory.getMerchant(row.merchantId);
      if (!merchant) {
        throw new LifecycleError("RECURRING_MERCHANT_NOT_FOUND", "Merchant was not found");
      }
      return {
        kind: "checkout",
        id: row.id,
        originalAmountMinor: row.amountMinor,
        originalFeeMinor: row.feeMinor,
        currency: row.currency,
        payerUserId: row.payerUserId,
        refundPayerUserId: merchant.ownerUserId,
        merchantId: row.merchantId,
      };
    }
    const [row] = await database
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.invoiceId!))
      .limit(1);
    if (!row) {
      throw new LifecycleError("REFUND_PAYMENT_NOT_FOUND", "Invoice was not found");
    }
    if (row.status !== "paid" && row.status !== "completed") {
      throw new LifecycleError(
        "REFUND_PAYMENT_NOT_ELIGIBLE",
        "Only a paid invoice can be refunded",
      );
    }
    if (!row.payerUserId) {
      throw new LifecycleError("REFUND_PAYMENT_NOT_ELIGIBLE", "Invoice has no TrustPay payer");
    }
    const merchant = await directory.getMerchant(row.merchantId);
    if (!merchant) {
      throw new LifecycleError("RECURRING_MERCHANT_NOT_FOUND", "Merchant was not found");
    }
    return {
      kind: "invoice",
      id: row.id,
      originalAmountMinor: row.amountMinor,
      originalFeeMinor: row.feeMinor,
      currency: row.currency,
      payerUserId: row.payerUserId,
      refundPayerUserId: merchant.ownerUserId,
      merchantId: row.merchantId,
    };
  }

  function refundTargetConditions(payment: ResolvedPayment) {
    if (payment.kind === "transfer") return eq(refunds.transferId, payment.id);
    if (payment.kind === "checkout") return eq(refunds.checkoutSessionId, payment.id);
    return eq(refunds.invoiceId, payment.id);
  }

  async function refundSums(
    payment: ResolvedPayment,
    statuses: readonly string[],
    excludeRefundId?: string,
  ): Promise<{ amountMinor: number; feeMinor: number }> {
    const rows = await database
      .select({
        amountMinor: refunds.amountMinor,
        feeReversalMinor: refunds.feeReversalMinor,
        id: refunds.id,
      })
      .from(refunds)
      .where(and(refundTargetConditions(payment), inArray(refunds.status, [...statuses])));
    let amountMinor = 0;
    let feeMinor = 0;
    for (const row of rows) {
      if (excludeRefundId && row.id === excludeRefundId) continue;
      amountMinor += row.amountMinor;
      feeMinor += row.feeReversalMinor;
    }
    return { amountMinor, feeMinor };
  }

  /** Parties of a stored refund (requester + approver-side user). */
  async function refundParties(row: RefundRow): Promise<{
    requesterUserId: string;
    approverUserId: string | null;
  }> {
    if (row.merchantId) {
      const merchant = await directory.getMerchant(row.merchantId);
      return {
        requesterUserId: row.requesterUserId,
        approverUserId: merchant?.ownerUserId ?? null,
      };
    }
    if (row.transferId) {
      const [transfer] = await database
        .select({ recipientUserId: transfers.recipientUserId })
        .from(transfers)
        .where(eq(transfers.id, row.transferId))
        .limit(1);
      return {
        requesterUserId: row.requesterUserId,
        approverUserId: transfer?.recipientUserId ?? null,
      };
    }
    return { requesterUserId: row.requesterUserId, approverUserId: null };
  }

  async function assertDisputeFree(payment: ResolvedPayment): Promise<void> {
    const disputed = await directory.hasOpenDispute({
      transferId: payment.kind === "transfer" ? payment.id : null,
      checkoutSessionId: payment.kind === "checkout" ? payment.id : null,
      invoiceId: payment.kind === "invoice" ? payment.id : null,
    });
    if (disputed) {
      throw new LifecycleError("REFUND_DISPUTED", "An open dispute blocks refunds on this payment");
    }
  }

  async function requestRefund(
    actor: LifecycleActor,
    input: RequestRefundInput,
  ): Promise<RefundRecord> {
    return await persist(async () => {
      assertPositiveAmountMinor(input.amountMinor);
      const currency = normalizeCurrencyCode(input.currency);
      if (!input.idempotencyKey?.trim()) {
        throw new LifecycleError("LIFECYCLE_INVALID_INPUT", "Idempotency key is required");
      }
      const existing = await findRefundByIdempotencyKey(input.idempotencyKey);
      if (existing) {
        if (existing.requesterUserId !== actor.userId && !isAdmin(actor)) {
          throw new LifecycleError("LIFECYCLE_FORBIDDEN", "Refund belongs to another user");
        }
        return toRefundRecord(existing);
      }
      const payment = await resolvePayment(input);
      if (payment.currency !== currency) {
        throw new LifecycleError(
          "LIFECYCLE_INVALID_CURRENCY",
          "Refund currency does not match the payment currency",
        );
      }
      if (payment.payerUserId !== actor.userId && !isAdmin(actor)) {
        throw new LifecycleError(
          "LIFECYCLE_FORBIDDEN",
          "Only the original payer can request a refund",
        );
      }
      await assertDisputeFree(payment);
      const consumed = await refundSums(payment, CONSUMING_REFUND_STATUSES);
      if (consumed.amountMinor + input.amountMinor > payment.originalAmountMinor) {
        throw new LifecycleError(
          "REFUND_EXCEEDS_CAPTURED",
          "Refunds cannot exceed the captured amount",
        );
      }
      // Risk screening before any money can move (money moves at approve,
      // where the evaluation is repeated).
      const payerWallet = await ledger.getBalanceByOwnerCurrency(
        payment.refundPayerUserId,
        currency,
      );
      const evaluation = await risk.evaluate({
        action: "refund",
        actorUserId: actor.userId,
        walletId: payerWallet?.walletId ?? null,
        counterpartyUserId: payment.refundPayerUserId,
        currency,
        amountMinor: input.amountMinor,
        meta: {
          paymentKind: payment.kind,
          paymentId: payment.id,
          originalAmountMinor: payment.originalAmountMinor,
          originalFeeMinor: payment.originalFeeMinor,
        },
      });
      if (evaluation.decision === "block") {
        throw new LifecycleError("REFUND_RISK_BLOCKED", "The refund was blocked by risk policy");
      }
      const [inserted] = await database
        .insert(refunds)
        .values({
          transferId: payment.kind === "transfer" ? payment.id : null,
          checkoutSessionId: payment.kind === "checkout" ? payment.id : null,
          invoiceId: payment.kind === "invoice" ? payment.id : null,
          merchantId: payment.merchantId,
          requesterUserId: actor.userId,
          currency,
          amountMinor: input.amountMinor,
          feeReversalMinor: 0,
          status: "requested",
          reason: input.reason?.trim() ? input.reason.trim() : null,
          idempotencyKey: input.idempotencyKey,
        })
        .onConflictDoNothing({ target: refunds.idempotencyKey })
        .returning();
      const row = inserted ?? (await findRefundByIdempotencyKey(input.idempotencyKey));
      if (!row) {
        throw new LifecycleError("LIFECYCLE_PERSISTENCE_FAILED", "Refund could not be created");
      }
      if (row.requesterUserId !== actor.userId && !isAdmin(actor)) {
        throw new LifecycleError("LIFECYCLE_FORBIDDEN", "Refund belongs to another user");
      }
      if (inserted) {
        await recordAudit({
          actorUserId: actor.userId,
          action: "refund.requested",
          entityType: "refund",
          entityId: row.id,
          currency,
          amountMinor: input.amountMinor,
          meta: { paymentKind: payment.kind, paymentId: payment.id },
        });
        await notify({
          userId: payment.refundPayerUserId,
          kind: "refund.requested",
          title: "Refund requested",
          body: `A refund of ${input.amountMinor} ${currency} minor units was requested.`,
          href: "/recurring",
          data: { refundId: row.id, amountMinor: input.amountMinor, currency },
        });
      }
      return toRefundRecord(row);
    });
  }

  async function approveRefund(
    actor: LifecycleActor,
    input: ApproveRefundInput,
  ): Promise<RefundRecord> {
    return await persist(async () => {
      const row = await findRefundById(input.refundId);
      if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Refund was not found");
      const payment = await resolvePayment({
        transferId: row.transferId ?? undefined,
        checkoutSessionId: row.checkoutSessionId ?? undefined,
        invoiceId: row.invoiceId ?? undefined,
      });
      const parties = await refundParties(row);
      if (!isAdmin(actor) && parties.approverUserId !== actor.userId) {
        throw new LifecycleError(
          "LIFECYCLE_FORBIDDEN",
          "Only the refund payer can approve this refund",
        );
      }
      if (row.status !== "requested") {
        throw new LifecycleError(
          "REFUND_NOT_REVIEWABLE",
          "Only a requested refund can be approved",
        );
      }
      await assertDisputeFree(payment);
      const consumed = await refundSums(payment, CONSUMING_REFUND_STATUSES, row.id);
      if (consumed.amountMinor + row.amountMinor > payment.originalAmountMinor) {
        throw new LifecycleError(
          "REFUND_EXCEEDS_CAPTURED",
          "Refunds cannot exceed the captured amount",
        );
      }
      const completedSums = await refundSums(payment, COMPLETED_REFUND_STATUSES, row.id);
      const remainingFee = payment.originalFeeMinor - completedSums.feeMinor;
      const feeReversalMinor =
        input.feeReversalMinor !== undefined
          ? input.feeReversalMinor
          : computeProRataFeeReversal({
              originalAmountMinor: payment.originalAmountMinor,
              originalFeeMinor: payment.originalFeeMinor,
              refundAmountMinor: row.amountMinor,
            });
      if (
        !Number.isSafeInteger(feeReversalMinor) ||
        feeReversalMinor < 0 ||
        feeReversalMinor > remainingFee ||
        feeReversalMinor > row.amountMinor
      ) {
        throw new LifecycleError(
          "REFUND_EXCEEDS_CAPTURED",
          "Fee reversal exceeds the fee captured on the original payment",
        );
      }

      const sourceWallet = await resolveRefundSourceWallet(payment, row);
      const destinationWallet = await resolveRefundDestinationWallet(payment, row);
      if (!sourceWallet || !destinationWallet) {
        throw new LifecycleError("REFUND_WALLET_NOT_FOUND", "Wallet was not found");
      }
      const evaluation = await risk.evaluate({
        action: "refund",
        actorUserId: actor.userId,
        walletId: sourceWallet.walletId,
        counterpartyUserId: row.requesterUserId,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: {
          paymentKind: payment.kind,
          paymentId: payment.id,
          refundId: row.id,
          feeReversalMinor,
        },
      });
      if (evaluation.decision !== "allow") {
        throw new LifecycleError("REFUND_RISK_BLOCKED", "The refund was blocked by risk policy");
      }

      const entries: { walletId: string; amountMinor: number; currency: string }[] = [];
      const fromPayerMinor = row.amountMinor - feeReversalMinor;
      if (fromPayerMinor > 0) {
        entries.push({
          walletId: sourceWallet.walletId,
          amountMinor: -fromPayerMinor,
          currency: row.currency,
        });
      }
      if (feeReversalMinor > 0) {
        const feeWalletId = await directory.findSystemWalletId("fee_revenue", row.currency);
        if (!feeWalletId) {
          throw new LifecycleError("REFUND_WALLET_NOT_FOUND", "Fee revenue wallet was not found");
        }
        entries.push({
          walletId: feeWalletId,
          amountMinor: -feeReversalMinor,
          currency: row.currency,
        });
      }
      entries.push({
        walletId: destinationWallet.walletId,
        amountMinor: row.amountMinor,
        currency: row.currency,
      });

      let postedId: string;
      try {
        const posted = await ledger.postTransaction({
          kind: "refund",
          currency: row.currency,
          entries,
          idempotencyKey: `refund:${row.id}`,
          actorUserId: actor.userId,
          referenceType: "refund",
          referenceId: row.id,
          meta: {
            paymentKind: payment.kind,
            paymentId: payment.id,
            feeReversalMinor,
            replayedFromRefund: row.amountMinor,
          },
        });
        postedId = posted.id;
      } catch (error) {
        mapLedgerError(error);
        throw error;
      }
      const completed = await updateRefund(row.id, {
        status: "completed",
        feeReversalMinor,
        ledgerTransactionId: postedId,
        reviewedById: actor.userId,
        completedAt: now(),
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: "refund.completed",
        entityType: "refund",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: {
          feeReversalMinor,
          ledgerTransactionId: postedId,
          paymentKind: payment.kind,
          paymentId: payment.id,
        },
      });
      await notify({
        userId: row.requesterUserId,
        kind: "refund.completed",
        title: "Refund completed",
        body: `You received a refund of ${row.amountMinor} ${row.currency} minor units.`,
        href: "/recurring",
        data: { refundId: row.id, amountMinor: row.amountMinor, currency: row.currency },
      });
      return toRefundRecord(completed);
    });
  }

  async function resolveRefundSourceWallet(
    payment: ResolvedPayment,
    row: RefundRow,
  ): Promise<{ walletId: string } | null> {
    if (payment.kind === "transfer") {
      const [transferRow] = await database
        .select({ walletToId: transfers.walletToId })
        .from(transfers)
        .where(eq(transfers.id, payment.id))
        .limit(1);
      if (transferRow?.walletToId) return { walletId: transferRow.walletToId };
      const balance = await ledger.getBalanceByOwnerCurrency(
        payment.refundPayerUserId,
        row.currency,
      );
      return balance ? { walletId: balance.walletId } : null;
    }
    const merchant = payment.merchantId ? await directory.getMerchant(payment.merchantId) : null;
    if (!merchant) return null;
    const walletId = await resolveMerchantWalletId(merchant, row.currency);
    return walletId ? { walletId } : null;
  }

  async function resolveRefundDestinationWallet(
    payment: ResolvedPayment,
    row: RefundRow,
  ): Promise<{ walletId: string } | null> {
    if (payment.kind === "transfer") {
      const [transferRow] = await database
        .select({ walletFromId: transfers.walletFromId })
        .from(transfers)
        .where(eq(transfers.id, payment.id))
        .limit(1);
      if (transferRow?.walletFromId) return { walletId: transferRow.walletFromId };
    }
    const balance = await ledger.getBalanceByOwnerCurrency(payment.payerUserId, row.currency);
    return balance ? { walletId: balance.walletId } : null;
  }

  async function rejectRefund(
    actor: LifecycleActor,
    input: RejectRefundInput,
  ): Promise<RefundRecord> {
    return await persist(async () => {
      const row = await findRefundById(input.refundId);
      if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Refund was not found");
      const parties = await refundParties(row);
      if (
        (parties.approverUserId !== null &&
          parties.approverUserId !== actor.userId &&
          !isAdmin(actor)) ||
        (parties.approverUserId === null && !isAdmin(actor))
      ) {
        throw new LifecycleError(
          "LIFECYCLE_FORBIDDEN",
          "Only the refund payer can reject this refund",
        );
      }
      if (row.status !== "requested") {
        throw new LifecycleError(
          "REFUND_NOT_REVIEWABLE",
          "Only a requested refund can be rejected",
        );
      }
      const rejected = await updateRefund(row.id, {
        status: "rejected",
        reviewedById: actor.userId,
        reason: input.reason?.trim() ? input.reason.trim() : row.reason,
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: "refund.rejected",
        entityType: "refund",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: { reason: input.reason ?? null },
      });
      await notify({
        userId: row.requesterUserId,
        kind: "refund.rejected",
        title: "Refund rejected",
        body: "The requested refund was rejected.",
        href: "/recurring",
        data: { refundId: row.id },
      });
      return toRefundRecord(rejected);
    });
  }

  async function getRefund(actor: LifecycleActor, refundId: string): Promise<RefundRecord> {
    return await persist(async () => {
      const row = await findRefundById(refundId);
      if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Refund was not found");
      const parties = await refundParties(row);
      if (
        !isAdmin(actor) &&
        parties.requesterUserId !== actor.userId &&
        parties.approverUserId !== actor.userId
      ) {
        throw new LifecycleError("LIFECYCLE_FORBIDDEN", "Refund belongs to another user");
      }
      return toRefundRecord(row);
    });
  }

  async function listRefunds(
    actor: LifecycleActor,
    input: {
      role?: "requester" | "merchant" | "all";
      status?: string;
      limit?: number;
      cursor?: string;
    },
  ): Promise<{ items: RefundRecord[]; nextCursor: string | null }> {
    return await persist(async () => {
      const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
      const role = input.role ?? "all";
      const merchantSide = or(
        eq(merchants.ownerUserId, actor.userId),
        eq(transfers.recipientUserId, actor.userId),
      );
      const conditions = [];
      if (role === "requester") conditions.push(eq(refunds.requesterUserId, actor.userId));
      else if (role === "merchant") conditions.push(merchantSide);
      else conditions.push(or(eq(refunds.requesterUserId, actor.userId), merchantSide));
      if (input.status) conditions.push(eq(refunds.status, input.status));
      if (input.cursor) {
        const cursorDate = new Date(input.cursor);
        if (!Number.isNaN(cursorDate.getTime())) {
          conditions.push(sql`${refunds.createdAt} < ${cursorDate.toISOString()}::timestamptz`);
        }
      }
      const rows = await database
        .select({ refund: refunds })
        .from(refunds)
        .leftJoin(transfers, eq(refunds.transferId, transfers.id))
        .leftJoin(merchants, eq(refunds.merchantId, merchants.id))
        .where(and(...conditions))
        .orderBy(desc(refunds.createdAt), desc(refunds.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      const nextCursor =
        rows.length > limit && page.length > 0
          ? (page[page.length - 1]?.refund.createdAt.toISOString() ?? null)
          : null;
      return { items: page.map((r) => toRefundRecord(r.refund)), nextCursor };
    });
  }

  // ---- Escrow release sweep ----------------------------------------------

  /**
   * Releases expired A04 escrow holds: captures each timed-out `transfer`
   * hold to the recipient wallet (same idempotency key as A04
   * `confirmTransfer`, so a race with recipient confirmation is safe).
   * Risk holds (`reason='risk_hold'`) are never auto-released here, and
   * transfers with an open dispute are skipped.
   */
  async function sweepExpiredEscrowHolds(
    input: { now?: Date; limit?: number; actorUserId?: string | null } = {},
  ): Promise<EscrowSweepResult> {
    return await persist(async () => {
      const at = input.now ?? now();
      const limit = Math.min(Math.max(input.limit ?? 100, 1), 500);
      const holds = await database
        .select()
        .from(walletHolds)
        .where(and(eq(walletHolds.status, "active"), eq(walletHolds.reason, "transfer_escrow")))
        .orderBy(asc(walletHolds.createdAt))
        .limit(limit);
      const result: EscrowSweepResult = {
        scanned: 0,
        released: 0,
        alreadyCaptured: 0,
        skippedDisputed: 0,
        skipped: 0,
      };
      for (const hold of holds) {
        const transferId = hold.idempotencyKey?.startsWith("transfer-hold:")
          ? hold.idempotencyKey.slice("transfer-hold:".length)
          : null;
        if (!transferId) {
          result.skipped += 1;
          continue;
        }
        const [transfer] = await database
          .select()
          .from(transfers)
          .where(eq(transfers.id, transferId))
          .limit(1);
        if (!transfer || transfer.status !== "held") {
          result.skipped += 1;
          continue;
        }
        const expiresAt =
          hold.expiresAt ?? new Date(transfer.createdAt.getTime() + ESCROW_RELEASE_TIMEOUT_MS);
        if (expiresAt > at) continue;
        result.scanned += 1;
        if (await directory.hasOpenDispute({ transferId: transfer.id })) {
          result.skippedDisputed += 1;
          continue;
        }
        const destinationWalletId =
          transfer.walletToId ??
          (await ledger.getBalanceByOwnerCurrency(transfer.recipientUserId, hold.currency))
            ?.walletId ??
          null;
        if (!destinationWalletId) {
          result.skipped += 1;
          continue;
        }
        try {
          const captured = await ledger.captureHold({
            holdId: hold.id,
            destinationWalletId,
            idempotencyKey: `transfer-capture:${transfer.id}`,
            actorUserId: input.actorUserId ?? transfer.senderUserId,
          });
          await database
            .update(transfers)
            .set({
              status: "completed",
              ledgerTransactionId: captured.ledgerTransactionId ?? transfer.ledgerTransactionId,
              completedAt: at,
              updatedAt: at,
            })
            .where(eq(transfers.id, transfer.id));
          result.released += 1;
          await recordAudit({
            actorUserId: input.actorUserId ?? transfer.senderUserId,
            action: "escrow.released",
            entityType: "transfer",
            entityId: transfer.id,
            currency: hold.currency,
            amountMinor: hold.amountMinor,
            meta: { holdId: hold.id, timeoutRelease: true },
          });
          await notify({
            userId: transfer.recipientUserId,
            kind: "payment.received",
            title: "Payment received",
            body: `Your held payment was released: ${hold.amountMinor} ${hold.currency} minor units.`,
            href: "/send",
            data: {
              transferId: transfer.id,
              amountMinor: hold.amountMinor,
              currency: hold.currency,
            },
          });
          await notify({
            userId: transfer.senderUserId,
            kind: "escrow.released",
            title: "Escrow released",
            body: "Your held payment timed out and was released to the recipient.",
            href: "/send",
            data: {
              transferId: transfer.id,
              amountMinor: hold.amountMinor,
              currency: hold.currency,
            },
          });
        } catch (error) {
          if (isLedgerError(error) && error.code === "LEDGER_HOLD_NOT_ACTIVE") {
            // Recipient confirmation (A04) won the race; nothing to do.
            result.alreadyCaptured += 1;
            continue;
          }
          mapLedgerError(error);
          throw error;
        }
      }
      return result;
    });
  }

  // ---- Recurring ----------------------------------------------------------

  async function findRecurringByIdempotencyKey(key: string): Promise<RecurringRow | null> {
    const [row] = await database
      .select()
      .from(recurringPayments)
      .where(eq(recurringPayments.idempotencyKey, key))
      .limit(1);
    return row ?? null;
  }

  async function findRecurringById(recurringId: string): Promise<RecurringRow | null> {
    const [row] = await database
      .select()
      .from(recurringPayments)
      .where(eq(recurringPayments.id, recurringId))
      .limit(1);
    return row ?? null;
  }

  async function updateRecurring(
    recurringId: string,
    patch: Partial<RecurringRow>,
  ): Promise<RecurringRow> {
    const [row] = await database
      .update(recurringPayments)
      .set({ ...patch, updatedAt: now() })
      .where(eq(recurringPayments.id, recurringId))
      .returning();
    if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Recurring payment was not found");
    return row;
  }

  async function assertRecurringAccess(
    actor: LifecycleActor,
    row: RecurringRow,
  ): Promise<{ merchantOwnerUserId: string | null }> {
    const merchant = await directory.getMerchant(row.merchantId);
    const merchantOwnerUserId = merchant?.ownerUserId ?? null;
    if (
      !isAdmin(actor) &&
      row.payerUserId !== actor.userId &&
      merchantOwnerUserId !== actor.userId
    ) {
      throw new LifecycleError("LIFECYCLE_FORBIDDEN", "Recurring payment belongs to another user");
    }
    return { merchantOwnerUserId };
  }

  async function createRecurring(
    actor: LifecycleActor,
    input: CreateRecurringInput,
  ): Promise<RecurringRecord> {
    return await persist(async () => {
      assertPositiveAmountMinor(input.amountMinor);
      const currency = normalizeCurrencyCode(input.currency);
      if (!input.idempotencyKey?.trim()) {
        throw new LifecycleError("LIFECYCLE_INVALID_INPUT", "Idempotency key is required");
      }
      const existing = await findRecurringByIdempotencyKey(input.idempotencyKey);
      if (existing) {
        if (existing.payerUserId !== actor.userId && !isAdmin(actor)) {
          throw new LifecycleError(
            "LIFECYCLE_FORBIDDEN",
            "Recurring payment belongs to another user",
          );
        }
        return toRecurringRecord(existing);
      }
      const merchant = await directory.getMerchant(input.merchantId);
      if (!merchant) {
        throw new LifecycleError("RECURRING_MERCHANT_NOT_FOUND", "Merchant was not found");
      }
      if (["disabled", "suspended", "archived", "rejected"].includes(merchant.status)) {
        throw new LifecycleError(
          "LIFECYCLE_INVALID_STATE",
          "Merchant cannot accept recurring payments",
        );
      }
      if (merchant.currency !== currency) {
        throw new LifecycleError(
          "LIFECYCLE_INVALID_CURRENCY",
          "Recurring currency does not match the merchant currency",
        );
      }
      const interval = input.interval as RecurringInterval;
      if (!["day", "week", "month", "year"].includes(interval)) {
        throw new LifecycleError("LIFECYCLE_INVALID_INPUT", "Interval is invalid");
      }
      const feeMinor = computeMerchantFeeMinor({
        amountMinor: input.amountMinor,
        feeBps: merchant.feeBps,
        feeFixedMinor: merchant.feeFixedMinor,
      });
      const at = now();
      const nextRunAt = input.startAt ?? advanceCadence(at, interval);
      if (input.endAt && input.endAt <= nextRunAt) {
        throw new LifecycleError("LIFECYCLE_INVALID_INPUT", "endAt must be after the first run");
      }
      const [inserted] = await database
        .insert(recurringPayments)
        .values({
          payerUserId: actor.userId,
          merchantId: input.merchantId,
          productId: input.productId ?? null,
          currency,
          amountMinor: input.amountMinor,
          feeMinor,
          feeBpsSnapshot: merchant.feeBps,
          interval,
          status: "active",
          nextRunAt,
          endAt: input.endAt ?? null,
          idempotencyKey: input.idempotencyKey,
          meta: { runs: [] },
        })
        .onConflictDoNothing({ target: recurringPayments.idempotencyKey })
        .returning();
      const row = inserted ?? (await findRecurringByIdempotencyKey(input.idempotencyKey));
      if (!row) {
        throw new LifecycleError(
          "LIFECYCLE_PERSISTENCE_FAILED",
          "Recurring payment could not be created",
        );
      }
      if (row.payerUserId !== actor.userId && !isAdmin(actor)) {
        throw new LifecycleError(
          "LIFECYCLE_FORBIDDEN",
          "Recurring payment belongs to another user",
        );
      }
      if (inserted) {
        await recordAudit({
          actorUserId: actor.userId,
          action: "recurring.created",
          entityType: "recurring_payment",
          entityId: row.id,
          currency,
          amountMinor: input.amountMinor,
          meta: { merchantId: input.merchantId, feeMinor, interval },
        });
      }
      return toRecurringRecord(row);
    });
  }

  async function getRecurring(
    actor: LifecycleActor,
    recurringId: string,
  ): Promise<RecurringRecord> {
    return await persist(async () => {
      const row = await findRecurringById(recurringId);
      if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Recurring payment was not found");
      await assertRecurringAccess(actor, row);
      return toRecurringRecord(row);
    });
  }

  async function listRecurring(
    actor: LifecycleActor,
    input: {
      role?: "payer" | "merchant" | "all";
      status?: string;
      limit?: number;
      cursor?: string;
    },
  ): Promise<{ items: RecurringRecord[]; nextCursor: string | null }> {
    return await persist(async () => {
      const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
      const role = input.role ?? "all";
      const conditions = [];
      if (role === "payer") {
        conditions.push(eq(recurringPayments.payerUserId, actor.userId));
      } else if (role === "merchant") {
        conditions.push(eq(merchants.ownerUserId, actor.userId));
      } else {
        conditions.push(
          or(
            eq(recurringPayments.payerUserId, actor.userId),
            eq(merchants.ownerUserId, actor.userId),
          ),
        );
      }
      if (input.status) conditions.push(eq(recurringPayments.status, input.status));
      if (input.cursor) {
        const cursorDate = new Date(input.cursor);
        if (!Number.isNaN(cursorDate.getTime())) {
          conditions.push(
            sql`${recurringPayments.createdAt} < ${cursorDate.toISOString()}::timestamptz`,
          );
        }
      }
      const rows = await database
        .select({ recurring: recurringPayments })
        .from(recurringPayments)
        .leftJoin(merchants, eq(recurringPayments.merchantId, merchants.id))
        .where(and(...conditions))
        .orderBy(desc(recurringPayments.createdAt), desc(recurringPayments.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      const nextCursor =
        rows.length > limit && page.length > 0
          ? (page[page.length - 1]?.recurring.createdAt.toISOString() ?? null)
          : null;
      return { items: page.map((r) => toRecurringRecord(r.recurring)), nextCursor };
    });
  }

  /** Payer-only lifecycle transitions (pause/resume/cancel). */
  async function transitionRecurring(
    actor: LifecycleActor,
    recurringId: string,
    action: "pause" | "resume" | "cancel",
  ): Promise<RecurringRecord> {
    return await persist(async () => {
      const row = await findRecurringById(recurringId);
      if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Recurring payment was not found");
      if (row.payerUserId !== actor.userId && !isAdmin(actor)) {
        throw new LifecycleError(
          "LIFECYCLE_FORBIDDEN",
          "Only the payer can change this recurring payment",
        );
      }
      const at = now();
      if (action === "pause") {
        if (row.status !== "active") {
          throw new LifecycleError(
            "LIFECYCLE_INVALID_STATE",
            "Only an active recurring payment can be paused",
          );
        }
        const updated = await updateRecurring(row.id, { status: "paused" });
        await recordAudit({
          actorUserId: actor.userId,
          action: "recurring.paused",
          entityType: "recurring_payment",
          entityId: row.id,
          currency: row.currency,
          amountMinor: row.amountMinor,
          meta: {},
        });
        return toRecurringRecord(updated);
      }
      if (action === "resume") {
        if (row.status !== "paused") {
          throw new LifecycleError(
            "LIFECYCLE_INVALID_STATE",
            "Only a paused recurring payment can be resumed",
          );
        }
        let nextRunAt = row.nextRunAt;
        let status = "active";
        if (nextRunAt === null || nextRunAt <= at) nextRunAt = at;
        if (row.endAt && nextRunAt > row.endAt) {
          status = "ended";
          nextRunAt = null;
        }
        const updated = await updateRecurring(row.id, { status, nextRunAt });
        await recordAudit({
          actorUserId: actor.userId,
          action: "recurring.resumed",
          entityType: "recurring_payment",
          entityId: row.id,
          currency: row.currency,
          amountMinor: row.amountMinor,
          meta: { nextRunAt: nextRunAt?.toISOString() ?? null },
        });
        return toRecurringRecord(updated);
      }
      if (row.status === "cancelled" || row.status === "ended") {
        throw new LifecycleError("LIFECYCLE_INVALID_STATE", "Recurring payment is already closed");
      }
      const updated = await updateRecurring(row.id, { status: "cancelled", nextRunAt: null });
      await recordAudit({
        actorUserId: actor.userId,
        action: "recurring.cancelled",
        entityType: "recurring_payment",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: {},
      });
      return toRecurringRecord(updated);
    });
  }

  async function findTransferByIdempotencyKey(key: string): Promise<TransferRow | null> {
    const [row] = await database
      .select()
      .from(transfers)
      .where(eq(transfers.idempotencyKey, key))
      .limit(1);
    return row ?? null;
  }

  function runRecordFromTransfer(
    recurring: RecurringRow,
    transfer: TransferRow,
    scheduledFor: Date,
  ): RecurringRunRecord {
    return {
      id: transfer.id,
      transferId: transfer.id,
      recurringId: recurring.id,
      scheduledFor: scheduledFor.toISOString(),
      status: transfer.status,
      amountMinor: transfer.amountMinor,
      feeMinor: transfer.feeMinor,
      netMinor: transfer.netMinor,
      ledgerTransactionId: transfer.ledgerTransactionId,
      reason: transfer.status,
      at: (transfer.completedAt ?? transfer.updatedAt).toISOString(),
    };
  }

  /**
   * Advances the schedule after a run attempt and appends the run to
   * `meta.runs` (capped). Called with a freshly-read row inside the run.
   */
  async function advanceAfterRun(
    row: RecurringRow,
    run: RecurringRunRecord,
    at: Date,
  ): Promise<RecurringRow> {
    const runs = [...parseRuns(row.meta), run].slice(-MAX_RUNS_KEPT);
    const next = advanceCadence(new Date(run.scheduledFor), row.interval as RecurringInterval);
    let status: string = row.status;
    let nextRunAt: Date | null = next;
    if (row.endAt && next > row.endAt) {
      status = "ended";
      nextRunAt = null;
    }
    return await updateRecurring(row.id, {
      status,
      nextRunAt,
      lastRunAt: new Date(run.scheduledFor),
      meta: { runs },
      updatedAt: at,
    });
  }

  async function failRun(
    row: RecurringRow,
    transferRow: TransferRow | null,
    merchantOwnerUserId: string | null,
    scheduledFor: Date,
    reason: string,
    riskDecision: string | null,
  ): Promise<RecurringRunResult> {
    const at = now();
    if (transferRow) {
      await database
        .update(transfers)
        .set({ status: "failed", riskDecision, updatedAt: at })
        .where(eq(transfers.id, transferRow.id));
    }
    const run: RecurringRunRecord = {
      id: transferRow?.id ?? null,
      transferId: transferRow?.id ?? null,
      recurringId: row.id,
      scheduledFor: scheduledFor.toISOString(),
      status: "failed",
      amountMinor: row.amountMinor,
      feeMinor: row.feeMinor,
      netMinor: row.amountMinor - row.feeMinor,
      ledgerTransactionId: null,
      reason,
      at: at.toISOString(),
    };
    const fresh = (await findRecurringById(row.id)) ?? row;
    const updated = await advanceAfterRun(fresh, run, at);
    await recordAudit({
      actorUserId: row.payerUserId,
      action: "recurring.run_failed",
      entityType: "recurring_payment",
      entityId: row.id,
      currency: row.currency,
      amountMinor: row.amountMinor,
      meta: { scheduledFor: run.scheduledFor, reason, transferId: run.transferId },
    });
    await notify({
      userId: row.payerUserId,
      kind: "recurring.failed",
      title: "Recurring payment failed",
      body: `Your recurring payment of ${row.amountMinor} ${row.currency} minor units could not be completed.`,
      href: "/recurring",
      data: { recurringId: row.id, amountMinor: row.amountMinor, currency: row.currency, reason },
    });
    void merchantOwnerUserId;
    return { recurring: toRecurringRecord(updated), run, replayed: false, skipped: false };
  }

  /**
   * Executes one scheduled recurring debit. Idempotent per scheduled run:
   * the transfer row idempotency key is
   * `recurring-run:{recurringId}:{scheduledForISO}`, so a worker retry or a
   * double-delivered job payload replays the original run without debiting
   * twice. Worker-retry safe by construction.
   */
  async function executeRecurringRun(
    recurringId: string,
    input: { scheduledFor?: Date; actorUserId?: string | null } = {},
  ): Promise<RecurringRunResult> {
    return await persist(async () => {
      const row = await findRecurringById(recurringId);
      if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Recurring payment was not found");
      const scheduledFor = input.scheduledFor ?? row.nextRunAt;
      if (!scheduledFor) {
        return { recurring: toRecurringRecord(row), run: null, replayed: false, skipped: true };
      }
      const runKey = `recurring-run:${row.id}:${scheduledFor.toISOString()}`;
      const existingTransfer = await findTransferByIdempotencyKey(runKey);
      if (existingTransfer) {
        const recordedRun =
          parseRuns(row.meta).find((r) => r.scheduledFor === scheduledFor.toISOString()) ??
          runRecordFromTransfer(row, existingTransfer, scheduledFor);
        return {
          recurring: toRecurringRecord(row),
          run: recordedRun,
          replayed: true,
          skipped: false,
        };
      }
      if (row.status !== "active") {
        return { recurring: toRecurringRecord(row), run: null, replayed: false, skipped: true };
      }
      if (row.nextRunAt && scheduledFor.getTime() !== row.nextRunAt.getTime()) {
        // Stale payload for a schedule that has already advanced.
        return { recurring: toRecurringRecord(row), run: null, replayed: false, skipped: true };
      }

      const merchant = await directory.getMerchant(row.merchantId);
      if (!merchant) {
        throw new LifecycleError("RECURRING_MERCHANT_NOT_FOUND", "Merchant was not found");
      }
      const payerBalance = await ledger.getBalanceByOwnerCurrency(row.payerUserId, row.currency);
      const recipientWalletId = await resolveMerchantWalletId(merchant, row.currency);
      if (!payerBalance || !recipientWalletId) {
        return await failRun(
          row,
          null,
          merchant.ownerUserId,
          scheduledFor,
          "wallet_not_found",
          null,
        );
      }
      const feeMinor = row.feeMinor;
      const netMinor = row.amountMinor - feeMinor;

      const [transferRow] = await database
        .insert(transfers)
        .values({
          senderUserId: row.payerUserId,
          recipientUserId: merchant.ownerUserId,
          recipientIdentifier: null,
          walletFromId: payerBalance.walletId,
          walletToId: recipientWalletId,
          currency: row.currency,
          amountMinor: row.amountMinor,
          feeMinor,
          netMinor,
          status: "pending",
          note: `Recurring payment ${row.id}`,
          idempotencyKey: runKey,
        })
        .onConflictDoNothing({ target: transfers.idempotencyKey })
        .returning();
      if (!transferRow) {
        const raced = await findTransferByIdempotencyKey(runKey);
        if (raced) {
          return {
            recurring: toRecurringRecord(row),
            run: runRecordFromTransfer(row, raced, scheduledFor),
            replayed: true,
            skipped: false,
          };
        }
        throw new LifecycleError(
          "LIFECYCLE_PERSISTENCE_FAILED",
          "Run transfer could not be created",
        );
      }

      const evaluation = await risk.evaluate({
        action: "recurring",
        actorUserId: row.payerUserId,
        walletId: payerBalance.walletId,
        counterpartyUserId: merchant.ownerUserId,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: {
          recurringId: row.id,
          merchantId: row.merchantId,
          scheduledFor: scheduledFor.toISOString(),
          feeMinor,
        },
      });
      if (evaluation.decision !== "allow") {
        return await failRun(
          row,
          transferRow,
          merchant.ownerUserId,
          scheduledFor,
          `risk_${evaluation.decision}`,
          evaluation.decision,
        );
      }

      const entries: { walletId: string; amountMinor: number; currency: string }[] = [
        { walletId: payerBalance.walletId, amountMinor: -row.amountMinor, currency: row.currency },
        { walletId: recipientWalletId, amountMinor: netMinor, currency: row.currency },
      ];
      if (feeMinor > 0) {
        const feeWalletId = await directory.findSystemWalletId("fee_revenue", row.currency);
        if (!feeWalletId) {
          return await failRun(
            row,
            transferRow,
            merchant.ownerUserId,
            scheduledFor,
            "fee_wallet_not_found",
            null,
          );
        }
        entries.push({ walletId: feeWalletId, amountMinor: feeMinor, currency: row.currency });
      }
      let postedId: string;
      try {
        const posted = await ledger.postTransaction({
          kind: "transfer",
          currency: row.currency,
          entries,
          idempotencyKey: `transfer:${transferRow.id}`,
          actorUserId: input.actorUserId ?? row.payerUserId,
          referenceType: "transfer",
          referenceId: transferRow.id,
          meta: { feeMinor, recurringId: row.id, scheduledFor: scheduledFor.toISOString() },
        });
        postedId = posted.id;
      } catch (error) {
        if (isLedgerError(error) && error.code === "LEDGER_INSUFFICIENT_FUNDS") {
          return await failRun(
            row,
            transferRow,
            merchant.ownerUserId,
            scheduledFor,
            "insufficient_funds",
            "allow",
          );
        }
        mapLedgerError(error);
        throw error;
      }
      const at = now();
      const [completedTransfer] = await database
        .update(transfers)
        .set({
          status: "completed",
          ledgerTransactionId: postedId,
          riskDecision: "allow",
          completedAt: at,
          updatedAt: at,
        })
        .where(eq(transfers.id, transferRow.id))
        .returning();
      const run: RecurringRunRecord = {
        id: transferRow.id,
        transferId: transferRow.id,
        recurringId: row.id,
        scheduledFor: scheduledFor.toISOString(),
        status: "completed",
        amountMinor: row.amountMinor,
        feeMinor,
        netMinor,
        ledgerTransactionId: postedId,
        reason: null,
        at: at.toISOString(),
      };
      const fresh = (await findRecurringById(row.id)) ?? row;
      const updated = await advanceAfterRun(fresh, run, at);
      void completedTransfer;
      await recordAudit({
        actorUserId: input.actorUserId ?? row.payerUserId,
        action: "recurring.run_completed",
        entityType: "recurring_payment",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: { scheduledFor: run.scheduledFor, transferId: transferRow.id, feeMinor },
      });
      await notify({
        userId: merchant.ownerUserId,
        kind: "recurring.paid",
        title: "Recurring payment received",
        body: `You received ${netMinor} ${row.currency} minor units from a recurring payment.`,
        href: "/recurring",
        data: {
          recurringId: row.id,
          transferId: transferRow.id,
          amountMinor: netMinor,
          currency: row.currency,
        },
      });
      await notify({
        userId: row.payerUserId,
        kind: "recurring.paid",
        title: "Recurring payment sent",
        body: `Your recurring payment of ${row.amountMinor} ${row.currency} minor units completed.`,
        href: "/recurring",
        data: {
          recurringId: row.id,
          transferId: transferRow.id,
          amountMinor: row.amountMinor,
          currency: row.currency,
        },
      });
      return { recurring: toRecurringRecord(updated), run, replayed: false, skipped: false };
    });
  }

  async function executeDueRecurring(
    input: { now?: Date; limit?: number } = {},
  ): Promise<DueRecurringResult> {
    return await persist(async () => {
      const at = input.now ?? now();
      const limit = Math.min(Math.max(input.limit ?? 100, 1), 500);
      const due = await database
        .select()
        .from(recurringPayments)
        .where(and(eq(recurringPayments.status, "active"), lte(recurringPayments.nextRunAt, at)))
        .orderBy(asc(recurringPayments.nextRunAt))
        .limit(limit);
      const summary: DueRecurringResult = { processed: 0, completed: 0, failed: 0, skipped: 0 };
      for (const row of due) {
        summary.processed += 1;
        try {
          const result = await executeRecurringRun(row.id, { scheduledFor: row.nextRunAt! });
          if (result.skipped) summary.skipped += 1;
          else if (result.run?.status === "completed") summary.completed += 1;
          else if (result.run?.status === "failed") summary.failed += 1;
          else summary.skipped += 1;
        } catch {
          summary.skipped += 1;
        }
      }
      return summary;
    });
  }

  async function listRecurringRuns(
    actor: LifecycleActor,
    recurringId: string,
  ): Promise<RecurringRunRecord[]> {
    return await persist(async () => {
      const row = await findRecurringById(recurringId);
      if (!row) throw new LifecycleError("LIFECYCLE_NOT_FOUND", "Recurring payment was not found");
      await assertRecurringAccess(actor, row);
      return parseRuns(row.meta);
    });
  }

  return {
    requestRefund,
    approveRefund,
    rejectRefund,
    getRefund,
    listRefunds,
    sweepExpiredEscrowHolds,
    createRecurring,
    getRecurring,
    listRecurring,
    pauseRecurring: (actor: LifecycleActor, recurringId: string) =>
      transitionRecurring(actor, recurringId, "pause"),
    resumeRecurring: (actor: LifecycleActor, recurringId: string) =>
      transitionRecurring(actor, recurringId, "resume"),
    cancelRecurring: (actor: LifecycleActor, recurringId: string) =>
      transitionRecurring(actor, recurringId, "cancel"),
    executeRecurringRun,
    executeDueRecurring,
    listRecurringRuns,
  };
}

export type LifecycleService = ReturnType<typeof createLifecycleService>;

export function createLifecycleServiceForRequest(): LifecycleService {
  const ledger = createLedgerService() as unknown as LifecycleLedgerPort;
  return createLifecycleService({
    ledger,
    risk: createRiskPortForRequest(),
    audit: ledger,
    directory: createDrizzleLifecycleDirectory(),
    notifier: createLifecycleNotifier(),
  });
}
