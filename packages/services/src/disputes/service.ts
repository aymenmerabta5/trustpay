import "server-only";

import { and, asc, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import {
  checkoutSessions,
  db as defaultDb,
  disputes,
  disputeEvents,
  invoices,
  ledgerEntries,
  transfers,
} from "@repo/database";
import { createLedgerService, isLedgerError, type AuditPort, type RiskPort } from "../ledger/index";
import { createRiskPortForRequest } from "../application/composition/ledger";
import { auditSensitiveRead } from "../risk/privacy/audit-read";
import { resolvePrivacyPepper } from "../risk/privacy/pepper";
import { redactForRole } from "../risk/privacy/retention";
import { createDrizzleDisputeDirectory, createDisputeNotifier } from "./adapters";
import type {
  DisputeActor,
  DisputeEventPage,
  DisputeEventRecord,
  DisputePage,
  DisputeRecord,
  OpenDisputeInput,
  ResolveDisputeInput,
} from "./contracts";
import { DisputeError, isDisputeError } from "./errors";
import {
  clampDisputeMetricsWindowDays,
  disputeMetricsWindowStart,
  summarizeDisputeMetrics,
  type DisputeMetrics,
} from "./metrics";
import type { DisputeDirectoryPort, DisputeLedgerPort, DisputeNotifierPort } from "./ports";
import {
  assertDisputeAmountWithinPayment,
  assertValidEvidenceUrl,
  canAdminContribute,
  canPartyContribute,
  canTransitionDispute,
  computeDisputeDueAt,
  computeResolutionPlan,
  isDisputeReasonCode,
  isTerminalDisputeStatus,
  isWithinEligibilityWindow,
  normalizeCurrencyCode,
  type ResolutionLegRole,
} from "./pure";

type Database = typeof defaultDb;
type DisputeRow = typeof disputes.$inferSelect;
type DisputeEventRow = typeof disputeEvents.$inferSelect;

export interface DisputesServiceDependencies {
  database?: Database;
  ledger?: DisputeLedgerPort;
  risk?: RiskPort;
  audit?: AuditPort;
  directory?: DisputeDirectoryPort;
  notifier?: DisputeNotifierPort;
  now?: () => Date;
}

function isAdminActor(actor: DisputeActor): boolean {
  return actor.role === "admin" || actor.role === "superAdmin";
}

function toDisputeRecord(row: DisputeRow): DisputeRecord {
  return { ...row };
}

function toDisputeEventRecord(row: DisputeEventRow): DisputeEventRecord {
  return { ...row };
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isDisputeError(error) || isLedgerError(error)) throw error;
    throw new DisputeError("DISPUTE_PERSISTENCE_FAILED", "The dispute could not be committed", {
      cause: error,
    });
  }
}

function mapResolutionLedgerError(error: unknown): never {
  if (isDisputeError(error)) throw error;
  if (isLedgerError(error)) {
    if (
      error.code === "LEDGER_INSUFFICIENT_FUNDS" ||
      error.code === "LEDGER_WALLET_NOT_FOUND" ||
      error.code === "LEDGER_WALLET_INACTIVE"
    ) {
      throw new DisputeError(
        "DISPUTE_RESOLUTION_FAILED",
        "The resolution could not be posted against the available wallets",
        { cause: error },
      );
    }
  }
  throw error;
}

interface ResolvedPayment {
  kind: "transfer" | "checkout" | "invoice";
  transferId: string | null;
  checkoutSessionId: string | null;
  invoiceId: string | null;
  merchantId: string | null;
  payerUserId: string | null;
  /** Counterparty user the dispute is opened against (seller). */
  againstUserId: string | null;
  currency: string;
  grossMinor: number;
  feeMinor: number;
  completedAt: Date | null;
  paid: boolean;
  originalLedgerTransactionId: string | null;
  buyerWalletIdHint: string | null;
  sellerWalletIdHint: string | null;
}

function parseCursor(cursor: string): Date | null {
  const date = new Date(cursor);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Fields of a dispute that may appear in the audit projection. Identifiers are
 * masked for auditors and hashed for administrators; analyst-style notes are
 * dropped for auditors by `redactForRole`.
 */
const DISPUTE_AUDIT_FIELDS = [
  "id",
  "status",
  "reasonCode",
  "amountMinor",
  "currency",
  "resolution",
  "resolutionNote",
  "openedByUserId",
  "againstUserId",
  "merchantId",
  "createdAt",
] as const;

export function createDisputesService(deps: DisputesServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const ledger: DisputeLedgerPort = deps.ledger ?? (createLedgerService() as DisputeLedgerPort);
  const risk: RiskPort = deps.risk ?? createRiskPortForRequest();
  const audit: AuditPort = deps.audit ?? ledger;
  const directory: DisputeDirectoryPort = deps.directory ?? createDrizzleDisputeDirectory(database);
  const notifier: DisputeNotifierPort = deps.notifier ?? createDisputeNotifier();
  const now = deps.now ?? (() => new Date());

  async function notify(input: Parameters<DisputeNotifierPort["publishToUser"]>[0]): Promise<void> {
    try {
      await notifier.publishToUser(input);
    } catch {
      // Notifications are best-effort and must never fail a dispute action.
    }
  }

  async function recordAudit(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    try {
      await audit.record(entry);
    } catch {
      // Domain audit is best-effort; the ledger writes its own audit rows.
    }
  }

  async function insertEvent(input: {
    disputeId: string;
    actorUserId: string | null;
    actorKind: string;
    eventType: string;
    body: string;
    evidenceUrl?: string | null;
    meta?: Record<string, unknown>;
  }): Promise<DisputeEventRow> {
    const [row] = await database
      .insert(disputeEvents)
      .values({
        disputeId: input.disputeId,
        actorUserId: input.actorUserId,
        actorKind: input.actorKind,
        eventType: input.eventType,
        body: input.body,
        evidenceUrl: input.evidenceUrl ?? null,
        meta: input.meta ?? {},
      })
      .returning();
    return row!;
  }

  async function findDisputeById(disputeId: string): Promise<DisputeRow | null> {
    const [row] = await database.select().from(disputes).where(eq(disputes.id, disputeId)).limit(1);
    return row ?? null;
  }

  async function findDisputeByIdempotencyKey(key: string): Promise<DisputeRow | null> {
    const [row] = await database
      .select()
      .from(disputes)
      .where(eq(disputes.idempotencyKey, key))
      .limit(1);
    return row ?? null;
  }

  async function merchantOwnerOf(row: DisputeRow): Promise<string | null> {
    if (!row.merchantId) return null;
    return await directory.getMerchantOwnerId(row.merchantId);
  }

  async function assertDisputeAccess(actor: DisputeActor, row: DisputeRow): Promise<string | null> {
    if (isAdminActor(actor)) return null;
    if (row.openedByUserId === actor.userId || row.againstUserId === actor.userId) return null;
    const owner = await merchantOwnerOf(row);
    if (owner !== null && owner === actor.userId) return null;
    throw new DisputeError("DISPUTE_FORBIDDEN", "Dispute belongs to another user");
  }

  function actorKindFor(
    actor: DisputeActor,
    row: DisputeRow,
    merchantOwner: string | null,
  ): string {
    if (isAdminActor(actor)) return "admin";
    if (row.openedByUserId === actor.userId) return "buyer";
    if (row.againstUserId === actor.userId || merchantOwner === actor.userId) return "seller";
    return "party";
  }

  async function notifyParties(
    row: DisputeRow,
    exceptUserId: string | null,
    input: Omit<Parameters<DisputeNotifierPort["publishToUser"]>[0], "userId">,
  ): Promise<void> {
    const recipients = new Set<string>();
    recipients.add(row.openedByUserId);
    if (row.againstUserId) recipients.add(row.againstUserId);
    for (const userId of recipients) {
      if (userId === exceptUserId) continue;
      await notify({ ...input, userId });
    }
  }

  // ---- Payment resolution (transfers/checkout/invoices, read-only) ----

  async function loadTransferPayment(transferId: string): Promise<ResolvedPayment | null> {
    const [row] = await database
      .select()
      .from(transfers)
      .where(eq(transfers.id, transferId))
      .limit(1);
    if (!row) return null;
    return {
      kind: "transfer",
      transferId: row.id,
      checkoutSessionId: null,
      invoiceId: null,
      merchantId: null,
      payerUserId: row.senderUserId,
      againstUserId: row.recipientUserId,
      currency: row.currency,
      grossMinor: row.amountMinor,
      feeMinor: row.feeMinor,
      completedAt: row.completedAt ?? row.createdAt,
      paid: row.status === "completed",
      originalLedgerTransactionId: row.ledgerTransactionId,
      buyerWalletIdHint: row.walletFromId,
      sellerWalletIdHint: row.walletToId,
    };
  }

  async function loadCheckoutPayment(checkoutSessionId: string): Promise<ResolvedPayment | null> {
    const [row] = await database
      .select()
      .from(checkoutSessions)
      .where(eq(checkoutSessions.id, checkoutSessionId))
      .limit(1);
    if (!row) return null;
    const owner = await directory.getMerchantOwnerId(row.merchantId);
    const payoutWalletId = await directory.getMerchantPayoutWalletId(row.merchantId);
    return {
      kind: "checkout",
      transferId: null,
      checkoutSessionId: row.id,
      invoiceId: null,
      merchantId: row.merchantId,
      payerUserId: row.payerUserId,
      againstUserId: owner,
      currency: row.currency,
      grossMinor: row.amountMinor,
      feeMinor: row.feeMinor,
      completedAt: row.paidAt ?? row.createdAt,
      paid:
        row.paidAt !== null ||
        row.status === "paid" ||
        row.status === "completed" ||
        row.status === "captured",
      originalLedgerTransactionId: row.ledgerTransactionId,
      buyerWalletIdHint: null,
      sellerWalletIdHint: payoutWalletId,
    };
  }

  async function loadInvoicePayment(invoiceId: string): Promise<ResolvedPayment | null> {
    const [row] = await database.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    if (!row) return null;
    const owner = await directory.getMerchantOwnerId(row.merchantId);
    const payoutWalletId = await directory.getMerchantPayoutWalletId(row.merchantId);
    return {
      kind: "invoice",
      transferId: null,
      checkoutSessionId: null,
      invoiceId: row.id,
      merchantId: row.merchantId,
      payerUserId: row.payerUserId,
      againstUserId: owner,
      currency: row.currency,
      grossMinor: row.amountMinor,
      feeMinor: row.feeMinor,
      completedAt: row.paidAt ?? row.createdAt,
      paid: row.paidAt !== null || row.status === "paid",
      originalLedgerTransactionId: row.ledgerTransactionId,
      buyerWalletIdHint: null,
      sellerWalletIdHint: payoutWalletId,
    };
  }

  async function loadPayment(input: OpenDisputeInput): Promise<ResolvedPayment> {
    const refs = [input.transferId, input.checkoutSessionId, input.invoiceId].filter(Boolean);
    if (refs.length !== 1) {
      throw new DisputeError(
        "DISPUTE_INVALID_INPUT",
        "Exactly one payment reference (transferId, checkoutSessionId, or invoiceId) is required",
      );
    }
    const payment = input.transferId
      ? await loadTransferPayment(input.transferId)
      : input.checkoutSessionId
        ? await loadCheckoutPayment(input.checkoutSessionId)
        : await loadInvoicePayment(input.invoiceId!);
    if (!payment) {
      throw new DisputeError("DISPUTE_PAYMENT_NOT_FOUND", "The referenced payment was not found");
    }
    return payment;
  }

  async function findBlockingDispute(payment: ResolvedPayment): Promise<DisputeRow | null> {
    const conditions = [];
    if (payment.transferId) conditions.push(eq(disputes.transferId, payment.transferId));
    else if (payment.checkoutSessionId)
      conditions.push(eq(disputes.checkoutSessionId, payment.checkoutSessionId));
    else if (payment.invoiceId) conditions.push(eq(disputes.invoiceId, payment.invoiceId));
    conditions.push(ne(disputes.status, "withdrawn"));
    const [row] = await database
      .select()
      .from(disputes)
      .where(and(...conditions))
      .orderBy(desc(disputes.createdAt))
      .limit(1);
    return row ?? null;
  }

  /** Escrow-backed when the original posting credited the escrow wallet. */
  async function isEscrowBacked(payment: ResolvedPayment): Promise<boolean> {
    const hint = payment.kind !== "transfer";
    if (!payment.originalLedgerTransactionId) return hint;
    const entries = await database
      .select({ walletId: ledgerEntries.walletId, amountMinor: ledgerEntries.amountMinor })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.transactionId, payment.originalLedgerTransactionId));
    if (entries.length === 0) return hint;
    for (const entry of entries) {
      if (entry.amountMinor <= 0) continue;
      const systemKind = await directory.getWalletSystemKind(entry.walletId);
      if (systemKind === "escrow") return true;
    }
    return false;
  }

  // ---- Open ------------------------------------------------------------

  async function openDispute(actor: DisputeActor, input: OpenDisputeInput): Promise<DisputeRecord> {
    return await persist(async () => {
      if (!isDisputeReasonCode(input.reasonCode)) {
        throw new DisputeError("DISPUTE_INVALID_INPUT", "Reason code is invalid");
      }
      const currency = normalizeCurrencyCode(input.currency);
      assertDisputeAmountWithinPayment(input.amountMinor, Number.MAX_SAFE_INTEGER);

      if (input.idempotencyKey?.trim()) {
        const existing = await findDisputeByIdempotencyKey(input.idempotencyKey.trim());
        if (existing) {
          if (existing.openedByUserId !== actor.userId) {
            throw new DisputeError("DISPUTE_FORBIDDEN", "Dispute belongs to another user");
          }
          return toDisputeRecord(existing);
        }
      }

      const payment = await loadPayment(input);
      if (payment.payerUserId === null || payment.payerUserId !== actor.userId) {
        throw new DisputeError(
          "DISPUTE_FORBIDDEN",
          "Only the payer of the original payment can open a dispute",
        );
      }
      if (!payment.againstUserId || payment.againstUserId === actor.userId) {
        throw new DisputeError(
          "DISPUTE_INVALID_INPUT",
          "A dispute cannot be opened against yourself",
        );
      }
      if (input.againstUserId && input.againstUserId !== payment.againstUserId) {
        throw new DisputeError(
          "DISPUTE_INVALID_INPUT",
          "againstUserId does not match the payment counterparty",
        );
      }
      if (!payment.paid) {
        throw new DisputeError(
          "DISPUTE_PAYMENT_NOT_ELIGIBLE",
          "Only completed payments can be disputed",
        );
      }
      if (payment.currency !== currency) {
        throw new DisputeError(
          "DISPUTE_INVALID_INPUT",
          "Currency does not match the original payment",
        );
      }
      assertDisputeAmountWithinPayment(input.amountMinor, payment.grossMinor);
      if (!isWithinEligibilityWindow(payment.completedAt, now())) {
        throw new DisputeError(
          "DISPUTE_PAYMENT_NOT_ELIGIBLE",
          "The buyer-protection window for this payment has closed",
        );
      }

      const blocking = await findBlockingDispute(payment);
      if (blocking) {
        if (blocking.status === "resolved") {
          throw new DisputeError(
            "DISPUTE_INVALID_TRANSITION",
            "This payment already has a resolved dispute",
          );
        }
        throw new DisputeError("DISPUTE_ALREADY_OPEN", "This payment already has an open dispute");
      }

      const evaluation = await risk.evaluate({
        action: "dispute",
        actorUserId: actor.userId,
        counterpartyUserId: payment.againstUserId,
        currency,
        amountMinor: input.amountMinor,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        meta: {
          reasonCode: input.reasonCode,
          transferId: payment.transferId,
          checkoutSessionId: payment.checkoutSessionId,
          invoiceId: payment.invoiceId,
        },
      });
      if (evaluation.decision === "block") {
        throw new DisputeError("DISPUTE_RISK_BLOCKED", "Risk policy blocked this dispute");
      }

      const at = now();
      const [row] = await database
        .insert(disputes)
        .values({
          transferId: payment.transferId,
          checkoutSessionId: payment.checkoutSessionId,
          invoiceId: payment.invoiceId,
          merchantId: payment.merchantId,
          openedByUserId: actor.userId,
          againstUserId: payment.againstUserId,
          currency,
          amountMinor: input.amountMinor,
          reasonCode: input.reasonCode,
          status: "open",
          idempotencyKey: input.idempotencyKey?.trim() ? input.idempotencyKey.trim() : null,
          dueAt: computeDisputeDueAt(at),
        })
        .onConflictDoNothing({ target: disputes.idempotencyKey })
        .returning();
      let created = row ?? null;
      if (!created && input.idempotencyKey?.trim()) {
        const existing = await findDisputeByIdempotencyKey(input.idempotencyKey.trim());
        if (existing && existing.openedByUserId === actor.userId) {
          return toDisputeRecord(existing);
        }
        if (existing) {
          throw new DisputeError("DISPUTE_FORBIDDEN", "Dispute belongs to another user");
        }
      }
      if (!created) {
        throw new DisputeError("DISPUTE_PERSISTENCE_FAILED", "Dispute could not be created");
      }

      await insertEvent({
        disputeId: created.id,
        actorUserId: actor.userId,
        actorKind: "buyer",
        eventType: "opened",
        body: input.details?.trim() ? input.details.trim() : input.reasonCode,
        meta: {
          reasonCode: input.reasonCode,
          amountMinor: input.amountMinor,
          currency,
          riskDecision: evaluation.decision,
        },
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: "dispute.opened",
        entityType: "dispute",
        entityId: created.id,
        currency,
        amountMinor: input.amountMinor,
        meta: {
          reasonCode: input.reasonCode,
          againstUserId: payment.againstUserId,
          transferId: payment.transferId,
          checkoutSessionId: payment.checkoutSessionId,
          invoiceId: payment.invoiceId,
          riskDecision: evaluation.decision,
        },
      });
      await notify({
        userId: payment.againstUserId,
        kind: "dispute.opened",
        title: "Dispute opened",
        body: "A dispute was opened on a payment involving you. Add your evidence before it goes under review.",
        href: `/disputes/${created.id}`,
        data: { disputeId: created.id, amountMinor: input.amountMinor, currency },
      });
      return toDisputeRecord(created);
    });
  }

  // ---- Read ------------------------------------------------------------

  async function getDispute(actor: DisputeActor, disputeId: string): Promise<DisputeRecord> {
    return await persist(async () => {
      const row = await findDisputeById(disputeId);
      if (!row) throw new DisputeError("DISPUTE_NOT_FOUND", "Dispute was not found");
      await assertDisputeAccess(actor, row);
      return toDisputeRecord(row);
    });
  }

  async function listDisputes(
    actor: DisputeActor,
    input: {
      role?: "opener" | "against" | "merchant" | "all";
      status?: string;
      limit?: number;
      cursor?: string;
    },
  ): Promise<DisputePage> {
    return await persist(async () => {
      const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
      const role = input.role ?? "all";
      const conditions = [];
      const admin = isAdminActor(actor);
      if (role === "opener") {
        conditions.push(eq(disputes.openedByUserId, actor.userId));
      } else if (role === "against") {
        conditions.push(eq(disputes.againstUserId, actor.userId));
      } else if (role === "merchant") {
        const merchantIds = await directory.listMerchantIdsForOwner(actor.userId);
        if (merchantIds.length === 0) return { items: [], nextCursor: null };
        conditions.push(inArray(disputes.merchantId, merchantIds));
      } else if (!admin) {
        const merchantIds = await directory.listMerchantIdsForOwner(actor.userId);
        const partyConditions = [
          eq(disputes.openedByUserId, actor.userId),
          eq(disputes.againstUserId, actor.userId),
        ];
        if (merchantIds.length > 0) {
          partyConditions.push(inArray(disputes.merchantId, merchantIds));
        }
        conditions.push(or(...partyConditions));
      }
      if (input.status) conditions.push(eq(disputes.status, input.status));
      if (input.cursor) {
        const cursorDate = parseCursor(input.cursor);
        if (cursorDate)
          conditions.push(sql`${disputes.createdAt} < ${cursorDate.toISOString()}::timestamptz`);
      }
      const rows = await database
        .select()
        .from(disputes)
        .where(and(...conditions))
        .orderBy(desc(disputes.createdAt), desc(disputes.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      const nextCursor =
        rows.length > limit && page.length > 0
          ? (page[page.length - 1]?.createdAt.toISOString() ?? null)
          : null;
      return { items: page.map(toDisputeRecord), nextCursor };
    });
  }

  async function listDisputeEvents(
    actor: DisputeActor,
    disputeId: string,
    input: { limit?: number; cursor?: string } = {},
  ): Promise<DisputeEventPage> {
    return await persist(async () => {
      const row = await findDisputeById(disputeId);
      if (!row) throw new DisputeError("DISPUTE_NOT_FOUND", "Dispute was not found");
      await assertDisputeAccess(actor, row);
      const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
      const conditions = [eq(disputeEvents.disputeId, disputeId)];
      if (input.cursor) {
        const cursorDate = parseCursor(input.cursor);
        if (cursorDate)
          conditions.push(
            sql`${disputeEvents.createdAt} > ${cursorDate.toISOString()}::timestamptz`,
          );
      }
      const rows = await database
        .select()
        .from(disputeEvents)
        .where(and(...conditions))
        .orderBy(asc(disputeEvents.createdAt), asc(disputeEvents.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      const nextCursor =
        rows.length > limit && page.length > 0
          ? (page[page.length - 1]?.createdAt.toISOString() ?? null)
          : null;
      return { items: page.map(toDisputeEventRecord), nextCursor };
    });
  }

  /**
   * Admin KPI summary over disputes opened in the trailing window. Amounts
   * are grouped per currency; the window defaults to 30 days and is clamped
   * to 1..365.
   */
  async function getMetrics(
    actor: DisputeActor,
    input: { days?: number } = {},
  ): Promise<DisputeMetrics> {
    return await persist(async () => {
      if (!isAdminActor(actor)) {
        throw new DisputeError("DISPUTE_FORBIDDEN", "Only administrators can read dispute metrics");
      }
      const days = clampDisputeMetricsWindowDays(input.days);
      const at = now();
      const rows = await database
        .select({
          currency: disputes.currency,
          amountMinor: disputes.amountMinor,
          status: disputes.status,
          resolution: disputes.resolution,
          reasonCode: disputes.reasonCode,
          dueAt: disputes.dueAt,
          resolvedAt: disputes.resolvedAt,
          createdAt: disputes.createdAt,
        })
        .from(disputes)
        .where(gte(disputes.createdAt, disputeMetricsWindowStart(at, days)));
      return summarizeDisputeMetrics(rows, { days, now: at });
    });
  }

  // ---- Evidence & messages ----------------------------------------------

  async function appendPartyEvent(
    actor: DisputeActor,
    disputeId: string,
    kind: "evidence" | "message",
    body: string,
    evidenceUrl: string | null,
  ): Promise<DisputeEventRecord> {
    return await persist(async () => {
      const trimmed = body.trim();
      if (!trimmed) {
        throw new DisputeError("DISPUTE_INVALID_INPUT", "Body is required");
      }
      const row = await findDisputeById(disputeId);
      if (!row) throw new DisputeError("DISPUTE_NOT_FOUND", "Dispute was not found");
      const merchantOwner = await merchantOwnerOf(row);
      const admin = isAdminActor(actor);
      const isParty =
        row.openedByUserId === actor.userId ||
        row.againstUserId === actor.userId ||
        merchantOwner === actor.userId;
      if (!admin && !isParty) {
        throw new DisputeError("DISPUTE_FORBIDDEN", "Only the dispute parties can contribute");
      }
      const allowed = admin ? canAdminContribute(row.status) : canPartyContribute(row.status);
      if (!allowed) {
        throw new DisputeError(
          "DISPUTE_INVALID_TRANSITION",
          "Evidence and messages are closed for this dispute",
        );
      }
      const actorKind = actorKindFor(actor, row, merchantOwner);
      const event = await insertEvent({
        disputeId: row.id,
        actorUserId: actor.userId,
        actorKind,
        eventType: kind === "evidence" ? "evidence_submitted" : "message",
        body: trimmed,
        evidenceUrl,
        meta: {},
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: kind === "evidence" ? "dispute.evidence_submitted" : "dispute.message_added",
        entityType: "dispute",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: { actorKind, hasEvidenceUrl: evidenceUrl !== null },
      });
      await notifyParties(row, actor.userId, {
        kind: kind === "evidence" ? "dispute.evidence" : "dispute.message",
        title: kind === "evidence" ? "Evidence added to dispute" : "New dispute message",
        body:
          kind === "evidence"
            ? "New evidence was added to a dispute involving you."
            : "A new message was added to a dispute involving you.",
        href: `/disputes/${row.id}`,
        data: { disputeId: row.id },
      });
      return toDisputeEventRecord(event);
    });
  }

  async function submitEvidence(
    actor: DisputeActor,
    disputeId: string,
    input: { body: string; evidenceUrl?: string },
  ): Promise<DisputeEventRecord> {
    const evidenceUrl = assertValidEvidenceUrl(input.evidenceUrl);
    return await appendPartyEvent(actor, disputeId, "evidence", input.body, evidenceUrl);
  }

  async function addDisputeMessage(
    actor: DisputeActor,
    disputeId: string,
    body: string,
  ): Promise<DisputeEventRecord> {
    return await appendPartyEvent(actor, disputeId, "message", body, null);
  }

  // ---- Escalate / withdraw ----------------------------------------------

  async function escalateDispute(
    actor: DisputeActor,
    disputeId: string,
    reason?: string,
  ): Promise<DisputeRecord> {
    return await persist(async () => {
      const row = await findDisputeById(disputeId);
      if (!row) throw new DisputeError("DISPUTE_NOT_FOUND", "Dispute was not found");
      await assertDisputeAccess(actor, row);
      if (!canTransitionDispute(row.status, "under_review")) {
        throw new DisputeError(
          "DISPUTE_INVALID_TRANSITION",
          "Only an open dispute can move under review",
        );
      }
      const [updated] = await database
        .update(disputes)
        .set({ status: "under_review", updatedAt: now() })
        .where(and(eq(disputes.id, row.id), eq(disputes.status, "open")))
        .returning();
      if (!updated) {
        throw new DisputeError(
          "DISPUTE_INVALID_TRANSITION",
          "Only an open dispute can move under review",
        );
      }
      const merchantOwner = await merchantOwnerOf(row);
      await insertEvent({
        disputeId: row.id,
        actorUserId: actor.userId,
        actorKind: actorKindFor(actor, row, merchantOwner),
        eventType: "escalated_to_review",
        body: reason?.trim() ? reason.trim() : "Dispute escalated for review",
        meta: {},
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: "dispute.escalated",
        entityType: "dispute",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: {},
      });
      await notifyParties(row, actor.userId, {
        kind: "dispute.escalated",
        title: "Dispute under review",
        body: "The dispute is under review. Evidence submissions are now closed.",
        href: `/disputes/${row.id}`,
        data: { disputeId: row.id },
      });
      return toDisputeRecord(updated);
    });
  }

  /**
   * Opener withdraws an open dispute. Service-level only: the frozen API
   * contract has no withdraw procedure (integrator note).
   */
  async function withdrawDispute(
    actor: DisputeActor,
    disputeId: string,
    reason?: string,
  ): Promise<DisputeRecord> {
    return await persist(async () => {
      const row = await findDisputeById(disputeId);
      if (!row) throw new DisputeError("DISPUTE_NOT_FOUND", "Dispute was not found");
      if (row.openedByUserId !== actor.userId) {
        throw new DisputeError("DISPUTE_FORBIDDEN", "Only the opener can withdraw a dispute");
      }
      if (!canTransitionDispute(row.status, "withdrawn")) {
        throw new DisputeError(
          "DISPUTE_INVALID_TRANSITION",
          "Only an open dispute can be withdrawn",
        );
      }
      const [updated] = await database
        .update(disputes)
        .set({ status: "withdrawn", updatedAt: now() })
        .where(and(eq(disputes.id, row.id), eq(disputes.status, "open")))
        .returning();
      if (!updated) {
        throw new DisputeError(
          "DISPUTE_INVALID_TRANSITION",
          "Only an open dispute can be withdrawn",
        );
      }
      await insertEvent({
        disputeId: row.id,
        actorUserId: actor.userId,
        actorKind: "buyer",
        eventType: "withdrawn",
        body: reason?.trim() ? reason.trim() : "Dispute withdrawn by the opener",
        meta: {},
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: "dispute.withdrawn",
        entityType: "dispute",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: {},
      });
      await notifyParties(row, actor.userId, {
        kind: "dispute.withdrawn",
        title: "Dispute withdrawn",
        body: "The dispute was withdrawn by the opener.",
        href: `/disputes/${row.id}`,
        data: { disputeId: row.id },
      });
      return toDisputeRecord(updated);
    });
  }

  // ---- Resolve (admin) ----------------------------------------------------

  async function resolveDispute(
    actor: DisputeActor,
    disputeId: string,
    input: ResolveDisputeInput,
  ): Promise<DisputeRecord> {
    return await persist(async () => {
      if (!isAdminActor(actor)) {
        throw new DisputeError("DISPUTE_FORBIDDEN", "Only administrators can resolve disputes");
      }
      const row = await findDisputeById(disputeId);
      if (!row) throw new DisputeError("DISPUTE_NOT_FOUND", "Dispute was not found");
      if (isTerminalDisputeStatus(row.status)) {
        throw new DisputeError("DISPUTE_INVALID_TRANSITION", "Dispute is already closed");
      }
      if (!canTransitionDispute(row.status, "resolved")) {
        throw new DisputeError(
          "DISPUTE_INVALID_TRANSITION",
          "Dispute cannot be resolved from its current state",
        );
      }

      const payment = await loadPayment({
        transferId: row.transferId ?? undefined,
        checkoutSessionId: row.checkoutSessionId ?? undefined,
        invoiceId: row.invoiceId ?? undefined,
        amountMinor: row.amountMinor,
        currency: row.currency,
        reasonCode: "other",
      });
      const escrowBacked = await isEscrowBacked(payment);
      const plan = computeResolutionPlan({
        grossMinor: payment.grossMinor,
        feeMinor: payment.feeMinor,
        disputeAmountMinor: row.amountMinor,
        resolution: input.resolution,
        ...(input.amountMinor !== undefined ? { buyerAmountMinor: input.amountMinor } : {}),
        escrowBacked,
      });

      // Risk before any money moves.
      const evaluation = await risk.evaluate({
        action: "dispute",
        actorUserId: actor.userId,
        counterpartyUserId: row.openedByUserId,
        currency: row.currency,
        amountMinor: row.amountMinor,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        meta: {
          disputeId: row.id,
          resolution: input.resolution,
          buyerAmountMinor: plan.buyerAmountMinor,
          phase: "resolution",
        },
      });
      if (evaluation.decision === "block") {
        throw new DisputeError("DISPUTE_RISK_BLOCKED", "Risk policy blocked this resolution");
      }
      if (evaluation.decision !== "allow") {
        throw new DisputeError(
          "DISPUTE_RESOLUTION_FAILED",
          `Resolution held by risk policy (${evaluation.decision})`,
        );
      }

      let ledgerTransactionId: string | null = null;
      if (plan.legs.length > 0) {
        const walletByRole: Partial<Record<ResolutionLegRole, string | null>> = {
          buyer:
            payment.buyerWalletIdHint ??
            (await ledger.getBalanceByOwnerCurrency(row.openedByUserId, row.currency))?.walletId ??
            null,
          seller:
            payment.sellerWalletIdHint ??
            (row.merchantId ? await directory.getMerchantPayoutWalletId(row.merchantId) : null) ??
            (row.againstUserId
              ? (await ledger.getBalanceByOwnerCurrency(row.againstUserId, row.currency))?.walletId
              : null) ??
            null,
          escrow: await directory.findSystemWalletId("escrow", row.currency),
          fee_revenue: await directory.findSystemWalletId("fee_revenue", row.currency),
        };
        walletByRole.payee = walletByRole.seller ?? null;

        const byWallet = new Map<string, number>();
        for (const leg of plan.legs) {
          const walletId = walletByRole[leg.role];
          if (!walletId) {
            throw new DisputeError(
              "DISPUTE_RESOLUTION_FAILED",
              `Resolution wallet for role ${leg.role} was not found`,
            );
          }
          byWallet.set(walletId, (byWallet.get(walletId) ?? 0) + leg.amountMinor);
        }
        const entries = [...byWallet.entries()]
          .filter(([, amountMinor]) => amountMinor !== 0)
          .map(([walletId, amountMinor]) => ({
            walletId,
            amountMinor,
            currency: row.currency,
          }));
        if (entries.length === 1) {
          // Aggregated legs collapsed to one wallet: nothing can move.
          ledgerTransactionId = null;
        } else if (entries.length >= 2) {
          let posted;
          try {
            posted = await ledger.postTransaction({
              kind: "dispute_resolution",
              currency: row.currency,
              entries,
              idempotencyKey: `dispute-resolution:${row.id}`,
              actorUserId: actor.userId,
              referenceType: "dispute",
              referenceId: row.id,
              meta: {
                resolution: input.resolution,
                buyerAmountMinor: plan.buyerAmountMinor,
                sellerCreditedMinor: plan.sellerCreditedMinor,
                originalLedgerTransactionId: payment.originalLedgerTransactionId,
                escrowBacked,
              },
            });
          } catch (error) {
            mapResolutionLedgerError(error);
            throw error;
          }
          ledgerTransactionId = posted.id;
        }
      }

      const at = now();
      const [updated] = await database
        .update(disputes)
        .set({
          status: "resolved",
          resolution: input.resolution,
          resolutionNote: input.resolutionNote?.trim() ? input.resolutionNote.trim() : null,
          decidedById: actor.userId,
          ledgerTransactionId,
          resolvedAt: at,
          updatedAt: at,
        })
        .where(and(eq(disputes.id, row.id), sql`${disputes.status} in ('open', 'under_review')`))
        .returning();
      if (!updated) {
        throw new DisputeError("DISPUTE_INVALID_TRANSITION", "Dispute is already closed");
      }

      await insertEvent({
        disputeId: row.id,
        actorUserId: actor.userId,
        actorKind: "admin",
        eventType: "resolved",
        body: input.resolutionNote?.trim() ? input.resolutionNote.trim() : input.resolution,
        meta: {
          resolution: input.resolution,
          buyerAmountMinor: plan.buyerAmountMinor,
          sellerCreditedMinor: plan.sellerCreditedMinor,
          ledgerTransactionId,
        },
      });
      await recordAudit({
        actorUserId: actor.userId,
        action: "dispute.resolved",
        entityType: "dispute",
        entityId: row.id,
        currency: row.currency,
        amountMinor: row.amountMinor,
        meta: {
          resolution: input.resolution,
          buyerAmountMinor: plan.buyerAmountMinor,
          ledgerTransactionId,
          escrowBacked,
        },
      });
      await notifyParties(row, null, {
        kind: "dispute.resolved",
        title: "Dispute resolved",
        body: `The dispute was resolved (${input.resolution}).`,
        href: `/disputes/${row.id}`,
        data: { disputeId: row.id, amountMinor: row.amountMinor, currency: row.currency },
      });
      return toDisputeRecord(updated);
    });
  }

  // ---- Audit projection (auditor / administrator, read-only) ---------------

  /**
   * Redacted, audited view of one dispute for auditors and administrators.
   * Identifiers are never returned raw (masked for auditors, hashed for
   * administrators) and every read appends a `privacy.sensitive_read` entry.
   */
  async function getDisputeAuditProjection(
    actor: DisputeActor,
    disputeId: string,
  ): Promise<Record<string, unknown>> {
    return await persist(async () => {
      const role = actor.role ?? null;
      if (!isAdminActor(actor) && role !== "auditor") {
        throw new DisputeError(
          "DISPUTE_FORBIDDEN",
          "Only auditors and administrators can export the audit view",
        );
      }
      const row = await findDisputeById(disputeId);
      if (!row) throw new DisputeError("DISPUTE_NOT_FOUND", "Dispute was not found");
      const projected = redactForRole(
        row as unknown as Record<string, unknown>,
        isAdminActor(actor) ? "supervisor" : "auditor",
        DISPUTE_AUDIT_FIELDS as unknown as readonly (keyof Record<string, unknown>)[],
        resolvePrivacyPepper().pepper,
      );
      await auditSensitiveRead(
        {
          record: async (entry) => {
            await audit.record({
              actorUserId: entry.actorUserId,
              action: entry.action,
              entityType: entry.entityType,
              entityId: entry.entityId ?? null,
              meta: entry.meta,
            });
          },
        },
        {
          actorUserId: actor.userId,
          purpose: "dispute_audit_export",
          entityType: "dispute",
          entityId: disputeId,
          role,
          fields: DISPUTE_AUDIT_FIELDS,
        },
      );
      return projected as Record<string, unknown>;
    });
  }

  return {
    openDispute,
    listDisputes,
    getDispute,
    getDisputeAuditProjection,
    submitEvidence,
    addDisputeMessage,
    escalateDispute,
    withdrawDispute,
    resolveDispute,
    listDisputeEvents,
    getMetrics,
  };
}

export type DisputesService = ReturnType<typeof createDisputesService>;
