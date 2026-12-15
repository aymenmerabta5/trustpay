import { and, eq } from "drizzle-orm";
import {
  auditLogs,
  contacts,
  ledgerEntries,
  ledgerTransactions,
  paymentRequests,
  wallets,
} from "../schema/index";
import type { SeedContext } from "./index";

/**
 * A04 demo data (idempotent): alice<->bob contacts, simulated top-ups so
 * the send flow works out of the box (DZD is the primary demo currency,
 * the fraud model's currency), and pending money requests (bob requests
 * money from alice) for the token-pay flow. Each top-up is a balanced
 * double-entry posting (user +amount, clearing -amount) with an
 * idempotency key, so re-running the seed never double-funds.
 */
export async function seedTransfers(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const aliceId = "trustpay_alice";
  const bobId = "trustpay_bob";

  for (const [userId, contactUserId] of [
    [aliceId, bobId],
    [bobId, aliceId],
  ] as const) {
    await db
      .insert(contacts)
      .values({ userId, contactUserId, label: "", isTrusted: true })
      .onConflictDoNothing({ target: [contacts.userId, contacts.contactUserId] });
  }

  const topups = [
    { userId: aliceId, currency: "USD", amountMinor: 50_000 }, // $500.00 simulated
    { userId: aliceId, currency: "DZD", amountMinor: 5_000_000 }, // 50,000.00 DZD
    { userId: bobId, currency: "DZD", amountMinor: 1_000_000 }, // 10,000.00 DZD
  ] as const;

  for (const topup of topups) {
    const topupKey = `seed:transfers:topup:${topup.userId}:${topup.currency}`;
    const [existingTopup] = await db
      .select({ id: ledgerTransactions.id })
      .from(ledgerTransactions)
      .where(eq(ledgerTransactions.idempotencyKey, topupKey))
      .limit(1);
    if (existingTopup) continue;

    const [userWallet] = await db
      .select()
      .from(wallets)
      .where(
        and(
          eq(wallets.ownerUserId, topup.userId),
          eq(wallets.currency, topup.currency),
          eq(wallets.kind, "user"),
        ),
      )
      .limit(1);
    const [clearingWallet] = await db
      .select()
      .from(wallets)
      .where(
        and(
          eq(wallets.kind, "system"),
          eq(wallets.systemKind, "clearing"),
          eq(wallets.currency, topup.currency),
        ),
      )
      .limit(1);
    if (!userWallet || !clearingWallet) continue;

    const amountMinor = topup.amountMinor;
    await db.transaction(async (tx) => {
      const [posted] = await tx
        .insert(ledgerTransactions)
        .values({
          kind: "topup",
          currency: topup.currency,
          idempotencyKey: topupKey,
          referenceType: "seed",
          referenceId: "transfers",
          actorUserId: topup.userId,
          meta: { seed: "transfers" },
        })
        .onConflictDoNothing({ target: ledgerTransactions.idempotencyKey })
        .returning();
      if (!posted) return;
      await tx.insert(ledgerEntries).values([
        {
          transactionId: posted.id,
          walletId: clearingWallet.id,
          currency: topup.currency,
          amountMinor: -amountMinor,
          kind: "debit",
          sequence: 0,
          balanceAfterMinor: clearingWallet.balanceMinor - amountMinor,
        },
        {
          transactionId: posted.id,
          walletId: userWallet.id,
          currency: topup.currency,
          amountMinor,
          kind: "credit",
          sequence: 1,
          balanceAfterMinor: userWallet.balanceMinor + amountMinor,
        },
      ]);
      const at = new Date();
      await tx
        .update(wallets)
        .set({ balanceMinor: clearingWallet.balanceMinor - amountMinor, updatedAt: at })
        .where(eq(wallets.id, clearingWallet.id));
      await tx
        .update(wallets)
        .set({ balanceMinor: userWallet.balanceMinor + amountMinor, updatedAt: at })
        .where(eq(wallets.id, userWallet.id));
      await tx.insert(auditLogs).values({
        actorUserId: topup.userId,
        action: "ledger.posted",
        entityType: "ledger_transaction",
        entityId: posted.id,
        currency: topup.currency,
        amountMinor: null,
        meta: { kind: "topup", idempotencyKey: topupKey, seed: "transfers" },
      });
    });
  }

  await db
    .insert(paymentRequests)
    .values({
      requesterUserId: bobId,
      payerUserId: aliceId,
      payerIdentifier: "@alice",
      currency: "USD",
      amountMinor: 2000,
      feeMinor: 0,
      note: "Dinner",
      status: "pending",
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      idempotencyKey: "seed:transfers:request:bob-to-alice-20",
    })
    .onConflictDoNothing({ target: paymentRequests.idempotencyKey });

  await db
    .insert(paymentRequests)
    .values({
      requesterUserId: bobId,
      payerUserId: aliceId,
      payerIdentifier: "@alice",
      currency: "DZD",
      amountMinor: 250_000,
      feeMinor: 0,
      note: "Dinner (DZD)",
      status: "pending",
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      idempotencyKey: "seed:transfers:request:bob-to-alice-2500-dzd",
    })
    .onConflictDoNothing({ target: paymentRequests.idempotencyKey });
}
