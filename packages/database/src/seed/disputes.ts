import { eq } from "drizzle-orm";
import {
  auditLogs,
  disputeEvents,
  disputes,
  ledgerEntries,
  ledgerTransactions,
  transfers,
  users,
  userProfiles,
  wallets,
} from "../schema/index";
import type { SeedContext } from "./index";

/**
 * A09 demo data (idempotent): a throwaway buyer/seller pair with its own
 * funded hoodie payment and an open buyer-protection dispute (photo
 * evidence attached) ready for the admin demo flow. Never touches the
 * Wave-1 seeded wallets/histories.
 *
 * Money path per posting is balanced double-entry:
 *  1. topup: buyer +6_500, clearing -6_500 (simulated external funds)
 *  2. transfer: seller +6_500, buyer -6_500 (completed hoodie payment)
 */
const BUYER_ID = "trustpay_dispute_buyer";
const SELLER_ID = "trustpay_dispute_seller";
const AMOUNT_MINOR = 6_500; // $65.00 hoodie
const TOPUP_KEY = "seed:disputes:topup:buyer:USD";
const TRANSFER_KEY = "seed:disputes:transfer:hoodie";
const DISPUTE_KEY = "seed:disputes:dispute:hoodie";

interface SeedWallet {
  id: string;
  balanceMinor: number;
}

async function ensureDemoUser(
  db: SeedContext["db"],
  user: { id: string; name: string; email: string; username: string },
): Promise<void> {
  await db
    .insert(users)
    .values({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: true,
      role: "user",
    })
    .onConflictDoNothing({ target: users.id });
  await db
    .insert(userProfiles)
    .values({
      userId: user.id,
      username: user.username,
      displayName: user.name,
      kycStatus: "verified",
      kycLevel: "basic",
    })
    .onConflictDoNothing({ target: userProfiles.userId });
}

async function ensureUserWallet(
  db: SeedContext["db"],
  userId: string,
  label: string,
): Promise<SeedWallet> {
  const rows = await db
    .select({ id: wallets.id, balanceMinor: wallets.balanceMinor, currency: wallets.currency })
    .from(wallets)
    .where(eq(wallets.ownerUserId, userId));
  const found = rows.find((row) => row.currency === "USD");
  if (found) return { id: found.id, balanceMinor: found.balanceMinor };
  const [row] = await db
    .insert(wallets)
    .values({
      ownerUserId: userId,
      kind: "user",
      label,
      currency: "USD",
      balanceMinor: 0,
      heldMinor: 0,
      status: "active",
    })
    .returning({ id: wallets.id, balanceMinor: wallets.balanceMinor });
  return { id: row!.id, balanceMinor: row!.balanceMinor };
}

export async function seedDisputes(ctx: SeedContext): Promise<void> {
  const { db } = ctx;

  await ensureDemoUser(db, {
    id: BUYER_ID,
    name: "Dispute Buyer",
    email: "dispute-buyer@trustpay.test",
    username: "dispute-buyer",
  });
  await ensureDemoUser(db, {
    id: SELLER_ID,
    name: "Dispute Seller",
    email: "dispute-seller@trustpay.test",
    username: "dispute-seller",
  });

  const buyerWallet = await ensureUserWallet(db, BUYER_ID, "dispute buyer USD");
  const sellerWallet = await ensureUserWallet(db, SELLER_ID, "dispute seller USD");

  const clearingRows = await db
    .select({ id: wallets.id, balanceMinor: wallets.balanceMinor, currency: wallets.currency })
    .from(wallets)
    .where(eq(wallets.systemKind, "clearing"));
  const clearingUsd = clearingRows.find((row) => row.currency === "USD");
  if (!clearingUsd) return;

  const [existingDispute] = await db
    .select({ id: disputes.id })
    .from(disputes)
    .where(eq(disputes.idempotencyKey, DISPUTE_KEY))
    .limit(1);
  if (existingDispute) return;

  const completedAt = new Date();
  await db.transaction(async (tx) => {
    // 1) Fund the buyer from simulated clearing (balanced).
    const [buyerNow] = await tx
      .select({ balanceMinor: wallets.balanceMinor })
      .from(wallets)
      .where(eq(wallets.id, buyerWallet.id))
      .for("update");
    const [clearingNow] = await tx
      .select({ balanceMinor: wallets.balanceMinor })
      .from(wallets)
      .where(eq(wallets.id, clearingUsd.id))
      .for("update");
    const [sellerNow] = await tx
      .select({ balanceMinor: wallets.balanceMinor })
      .from(wallets)
      .where(eq(wallets.id, sellerWallet.id))
      .for("update");
    if (!buyerNow || !clearingNow || !sellerNow) return;

    const [topupTx] = await tx
      .insert(ledgerTransactions)
      .values({
        kind: "topup",
        currency: "USD",
        idempotencyKey: TOPUP_KEY,
        referenceType: "seed",
        referenceId: "disputes",
        actorUserId: BUYER_ID,
        meta: { seed: "disputes" },
      })
      .onConflictDoNothing({ target: ledgerTransactions.idempotencyKey })
      .returning();
    let buyerBalance = buyerNow.balanceMinor;
    let clearingBalance = clearingNow.balanceMinor;
    if (topupTx) {
      await tx.insert(ledgerEntries).values([
        {
          transactionId: topupTx.id,
          walletId: clearingUsd.id,
          currency: "USD",
          amountMinor: -AMOUNT_MINOR,
          kind: "debit",
          sequence: 0,
          balanceAfterMinor: clearingBalance - AMOUNT_MINOR,
        },
        {
          transactionId: topupTx.id,
          walletId: buyerWallet.id,
          currency: "USD",
          amountMinor: AMOUNT_MINOR,
          kind: "credit",
          sequence: 1,
          balanceAfterMinor: buyerBalance + AMOUNT_MINOR,
        },
      ]);
      clearingBalance -= AMOUNT_MINOR;
      buyerBalance += AMOUNT_MINOR;
      const at = new Date();
      await tx
        .update(wallets)
        .set({ balanceMinor: clearingBalance, updatedAt: at })
        .where(eq(wallets.id, clearingUsd.id));
      await tx
        .update(wallets)
        .set({ balanceMinor: buyerBalance, updatedAt: at })
        .where(eq(wallets.id, buyerWallet.id));
      await tx.insert(auditLogs).values({
        actorUserId: BUYER_ID,
        action: "ledger.posted",
        entityType: "ledger_transaction",
        entityId: topupTx.id,
        currency: "USD",
        amountMinor: null,
        meta: { kind: "topup", idempotencyKey: TOPUP_KEY, seed: "disputes" },
      });
    }

    // 2) Completed hoodie payment buyer -> seller (balanced).
    const [transferTx] = await tx
      .insert(ledgerTransactions)
      .values({
        kind: "transfer",
        currency: "USD",
        idempotencyKey: TRANSFER_KEY,
        referenceType: "transfer",
        referenceId: null,
        actorUserId: BUYER_ID,
        meta: { seed: "disputes", note: "Hoodie" },
      })
      .onConflictDoNothing({ target: ledgerTransactions.idempotencyKey })
      .returning();
    let sellerBalance = sellerNow.balanceMinor;
    let transferId: string | null = null;
    if (transferTx) {
      const [transfer] = await tx
        .insert(transfers)
        .values({
          senderUserId: BUYER_ID,
          recipientUserId: SELLER_ID,
          recipientIdentifier: "@dispute-seller",
          walletFromId: buyerWallet.id,
          walletToId: sellerWallet.id,
          currency: "USD",
          amountMinor: AMOUNT_MINOR,
          feeMinor: 0,
          netMinor: AMOUNT_MINOR,
          status: "completed",
          note: "Hoodie",
          idempotencyKey: TRANSFER_KEY,
          ledgerTransactionId: transferTx.id,
          riskDecision: "allow",
          completedAt,
        })
        .onConflictDoNothing({ target: transfers.idempotencyKey })
        .returning({ id: transfers.id });
      transferId = transfer?.id ?? null;
      if (transferId) {
        await tx
          .update(ledgerTransactions)
          .set({ referenceId: transferId })
          .where(eq(ledgerTransactions.id, transferTx.id));
        await tx.insert(ledgerEntries).values([
          {
            transactionId: transferTx.id,
            walletId: buyerWallet.id,
            currency: "USD",
            amountMinor: -AMOUNT_MINOR,
            kind: "debit",
            sequence: 0,
            balanceAfterMinor: buyerBalance - AMOUNT_MINOR,
          },
          {
            transactionId: transferTx.id,
            walletId: sellerWallet.id,
            currency: "USD",
            amountMinor: AMOUNT_MINOR,
            kind: "credit",
            sequence: 1,
            balanceAfterMinor: sellerBalance + AMOUNT_MINOR,
          },
        ]);
        buyerBalance -= AMOUNT_MINOR;
        sellerBalance += AMOUNT_MINOR;
        const at = new Date();
        await tx
          .update(wallets)
          .set({ balanceMinor: buyerBalance, updatedAt: at })
          .where(eq(wallets.id, buyerWallet.id));
        await tx
          .update(wallets)
          .set({ balanceMinor: sellerBalance, updatedAt: at })
          .where(eq(wallets.id, sellerWallet.id));
        await tx.insert(auditLogs).values({
          actorUserId: BUYER_ID,
          action: "ledger.posted",
          entityType: "ledger_transaction",
          entityId: transferTx.id,
          currency: "USD",
          amountMinor: null,
          meta: { kind: "transfer", idempotencyKey: TRANSFER_KEY, seed: "disputes" },
        });
      }
    }
    if (!transferId) {
      const [existing] = await tx
        .select({ id: transfers.id })
        .from(transfers)
        .where(eq(transfers.idempotencyKey, TRANSFER_KEY))
        .limit(1);
      transferId = existing?.id ?? null;
    }
    if (!transferId) return;

    // 3) Open buyer-protection dispute with photo evidence.
    const [dispute] = await tx
      .insert(disputes)
      .values({
        transferId,
        openedByUserId: BUYER_ID,
        againstUserId: SELLER_ID,
        currency: "USD",
        amountMinor: AMOUNT_MINOR,
        reasonCode: "product_not_received",
        status: "open",
        idempotencyKey: DISPUTE_KEY,
        dueAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      })
      .onConflictDoNothing({ target: disputes.idempotencyKey })
      .returning({ id: disputes.id });
    if (!dispute) return;
    await tx.insert(disputeEvents).values([
      {
        disputeId: dispute.id,
        actorUserId: BUYER_ID,
        actorKind: "buyer",
        eventType: "opened",
        body: "The hoodie never arrived. Tracking has not moved in 10 days.",
        meta: { reasonCode: "product_not_received", seed: "disputes" },
      },
      {
        disputeId: dispute.id,
        actorUserId: BUYER_ID,
        actorKind: "buyer",
        eventType: "evidence_submitted",
        body: "Photo evidence: empty delivery box and stalled tracking screenshot.",
        evidenceUrl: "https://trustpay.test/evidence/hoodie-photo.jpg",
        meta: { seed: "disputes" },
      },
    ]);
    await tx.insert(auditLogs).values({
      actorUserId: BUYER_ID,
      action: "dispute.opened",
      entityType: "dispute",
      entityId: dispute.id,
      currency: "USD",
      amountMinor: AMOUNT_MINOR,
      meta: { reasonCode: "product_not_received", seed: "disputes" },
    });
  });
}
