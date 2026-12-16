import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { db as defaultDb, disputeEvents, disputes, refunds, wallets } from "@repo/database";
import { isLedgerError, type LedgerPort } from "../ledger/index";
import { createNotificationServiceForRequest } from "../application/composition/notifications";
import { LabError } from "./errors";
import type { LabDisputesPort, LabRefundsPort, LabTierNotifierPort } from "./ports";

type Database = typeof defaultDb;

/**
 * Standalone lab adapters over the frozen `refunds` / `disputes` tables.
 *
 * INTEGRATOR NOTE (Wave 3): A07 (refunds) and A09 (disputes) are parallel
 * Wave 2 slices. These adapters deliberately implement only the slice the
 * lab needs — record a step, post the balanced ledger movement when the
 * defense allows — against the frozen schemas, so this branch compiles and
 * runs standalone. Wave 3 must re-verify `refund_abuse` /
 * `chargeback_abuse` against the real A07/A09 services (status enums,
 * fee-reversal policy, decision workflow) and swap these adapters behind
 * the same ports if their contracts differ.
 */

async function persistLabRefund<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof LabError) throw error;
    if (isLedgerError(error)) {
      throw new LabError("LAB_PERSISTENCE_FAILED", "The lab refund could not be committed", {
        cause: error,
      });
    }
    throw new LabError("LAB_PERSISTENCE_FAILED", "The lab refund could not be committed", {
      cause: error,
    });
  }
}

export function createLabRefundAdapter(deps: {
  database?: Database;
  ledger: LedgerPort;
}): LabRefundsPort {
  const database = deps.database ?? defaultDb;
  const ledger = deps.ledger;
  return {
    async recordRefundStep(input) {
      return await persistLabRefund(async () => {
        const [existing] = await database
          .select()
          .from(refunds)
          .where(eq(refunds.idempotencyKey, input.idempotencyKey))
          .limit(1);
        if (existing) {
          return {
            refundId: existing.id,
            posted: existing.status === "completed",
            ledgerTransactionId: existing.ledgerTransactionId,
          };
        }
        const [row] = await database
          .insert(refunds)
          .values({
            transferId: input.transferId,
            requesterUserId: input.requesterUserId,
            currency: input.currency,
            amountMinor: input.amountMinor,
            feeReversalMinor: 0,
            status: "requested",
            reason: `lab run ${input.runId} step ${input.stepIndex}`,
            idempotencyKey: input.idempotencyKey,
          })
          .returning();
        if (input.decision !== "allow") {
          // Held/blocked: the refund row stays `requested` for review; no
          // money moves. The row still counts toward refund-velocity
          // signals for later steps (by design).
          return { refundId: row!.id, posted: false, ledgerTransactionId: null };
        }
        // Allowed: reverse merchant -> buyer with a balanced posting.
        const posted = await ledger.postTransaction({
          kind: "refund",
          currency: input.currency,
          entries: [
            {
              walletId: await walletIdForUser(database, input.merchantUserId, input.currency),
              amountMinor: -input.amountMinor,
              currency: input.currency,
            },
            {
              walletId: await walletIdForUser(database, input.requesterUserId, input.currency),
              amountMinor: input.amountMinor,
              currency: input.currency,
            },
          ],
          idempotencyKey: `lab-refund:${row!.id}`,
          actorUserId: input.requesterUserId,
          referenceType: "refund",
          referenceId: row!.id,
          meta: { labRunId: input.runId, stepIndex: input.stepIndex },
        });
        const [updated] = await database
          .update(refunds)
          .set({ status: "completed", ledgerTransactionId: posted.id })
          .where(eq(refunds.id, row!.id))
          .returning();
        return {
          refundId: updated!.id,
          posted: true,
          ledgerTransactionId: posted.id,
        };
      });
    },
  };
}

async function walletIdForUser(
  database: Database,
  userId: string,
  currency: string,
): Promise<string> {
  const [row] = await database
    .select({ id: wallets.id })
    .from(wallets)
    .where(
      and(
        eq(wallets.ownerUserId, userId),
        eq(wallets.currency, currency),
        eq(wallets.kind, "user"),
      ),
    )
    .orderBy(asc(wallets.createdAt))
    .limit(1);
  if (!row) {
    throw new LabError("LAB_WALLET_NOT_FOUND", "Lab wallet was not found");
  }
  return row.id;
}

export function createLabDisputeAdapter(deps: {
  database?: Database;
  ledger: LedgerPort;
}): LabDisputesPort {
  const database = deps.database ?? defaultDb;
  const ledger = deps.ledger;
  return {
    async openDispute(input) {
      return await persistLabRefund(async () => {
        const [existing] = await database
          .select()
          .from(disputes)
          .where(eq(disputes.idempotencyKey, input.idempotencyKey))
          .limit(1);
        if (existing) return { disputeId: existing.id };
        const [row] = await database
          .insert(disputes)
          .values({
            transferId: input.transferId,
            openedByUserId: input.openedByUserId,
            againstUserId: input.againstUserId,
            currency: input.currency,
            amountMinor: input.amountMinor,
            reasonCode: "unauthorized",
            status: "open",
            idempotencyKey: input.idempotencyKey,
          })
          .returning();
        await database.insert(disputeEvents).values({
          disputeId: row!.id,
          actorUserId: input.openedByUserId,
          actorKind: "buyer",
          eventType: "opened",
          body: `Lab chargeback opened (run ${input.runId}).`,
          meta: { labRunId: input.runId },
        });
        return { disputeId: row!.id };
      });
    },
    async addEvidence(input) {
      return await persistLabRefund(async () => {
        await database.insert(disputeEvents).values({
          disputeId: input.disputeId,
          actorUserId: input.actorUserId,
          actorKind: input.actorKind,
          eventType: "evidence",
          body: input.body,
          meta: { lab: true },
        });
      });
    },
    async resolveDispute(input) {
      return await persistLabRefund(async () => {
        if (input.resolution === "seller_wins") {
          await database
            .update(disputes)
            .set({
              status: "resolved",
              resolution: "seller_wins",
              decidedById: input.decidedByUserId,
              resolvedAt: new Date(),
            })
            .where(eq(disputes.id, input.disputeId));
          await database.insert(disputeEvents).values({
            disputeId: input.disputeId,
            actorUserId: input.decidedByUserId,
            actorKind: "admin",
            eventType: "resolved",
            body: "Seller evidence accepted; chargeback rejected, no funds moved.",
            meta: { lab: true },
          });
          return { posted: false, ledgerTransactionId: null };
        }
        const posted = await ledger.postTransaction({
          kind: "dispute",
          currency: input.currency,
          entries: [
            {
              walletId: input.sellerWalletId,
              amountMinor: -input.amountMinor,
              currency: input.currency,
            },
            {
              walletId: input.buyerWalletId,
              amountMinor: input.amountMinor,
              currency: input.currency,
            },
          ],
          idempotencyKey: input.idempotencyKey,
          actorUserId: input.decidedByUserId,
          referenceType: "dispute",
          referenceId: input.disputeId,
          meta: { resolution: "buyer_wins", lab: true },
        });
        await database
          .update(disputes)
          .set({
            status: "resolved",
            resolution: "buyer_wins",
            decidedById: input.decidedByUserId,
            ledgerTransactionId: posted.id,
            resolvedAt: new Date(),
          })
          .where(eq(disputes.id, input.disputeId));
        await database.insert(disputeEvents).values({
          disputeId: input.disputeId,
          actorUserId: input.decidedByUserId,
          actorKind: "admin",
          eventType: "resolved",
          body: "Chargeback accepted; funds reversed to buyer (attack drained).",
          meta: { lab: true },
        });
        return { posted: true, ledgerTransactionId: posted.id };
      });
    },
  };
}

/**
 * Tier 3/4 showcase notifications go through the real per-user notifications
 * service (stored in `notifications`), so the staff inbox and the affected lab
 * persona's inbox receive a durable receipt.
 */
export function createLabTierNotifier(): LabTierNotifierPort {
  return {
    async publish(draft) {
      const notifications = createNotificationServiceForRequest();
      const record = await notifications.publish(
        { userId: draft.recipientUserId },
        {
          kind: draft.kind,
          title: draft.title,
          body: draft.body,
          ...(draft.href ? { href: draft.href } : {}),
          data: draft.data,
        },
      );
      return { id: record.id };
    },
  };
}
