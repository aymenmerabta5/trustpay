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
 * A04 demo data (idempotent): alice<->bob contacts, a simulated top-up so
 * the send flow works out of the box, and one pending money request
 * (bob requests $20.00 from alice) for the token-pay flow. The top-up is
 * a balanced double-entry posting (user +amount, clearing -amount) with
 * an idempotency key, so re-running the seed never double-funds.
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

  const topupKey = "seed:transfers:topup:alice:USD";
  const [existingTopup] = await db
    .select({ id: ledgerTransactions.id })
    .from(ledgerTransactions)
    .where(eq(ledgerTransactions.idempotencyKey, topupKey))
    .limit(1);
  if (!existingTopup) {
    const [aliceWallet] = await db
      .select()
      .from(wallets)
      .where(
        and(
          eq(wallets.ownerUserId, aliceId),
          eq(wallets.currency, "USD"),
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
          eq(wallets.currency, "USD"),
        ),
      )
      .limit(1);
    if (aliceWallet && clearingWallet) {
      const amountMinor = 50_000; // $500.00 simulated
      await db.transaction(async (tx) => {
        const [posted] = await tx
          .insert(ledgerTransactions)
          .values({
            kind: "topup",
            currency: "USD",
            idempotencyKey: topupKey,
            referenceType: "seed",
            referenceId: "transfers",
            actorUserId: aliceId,
            meta: { seed: "transfers" },
          })
          .onConflictDoNothing({ target: ledgerTransactions.idempotencyKey })
          .returning();
        if (!posted) return;
        await tx.insert(ledgerEntries).values([
          {
            transactionId: posted.id,
            walletId: clearingWallet.id,
            currency: "USD",
            amountMinor: -amountMinor,
            kind: "debit",
            sequence: 0,
            balanceAfterMinor: clearingWallet.balanceMinor - amountMinor,
          },
          {
            transactionId: posted.id,
            walletId: aliceWallet.id,
            currency: "USD",
            amountMinor,
            kind: "credit",
            sequence: 1,
            balanceAfterMinor: aliceWallet.balanceMinor + amountMinor,
          },
        ]);
        const at = new Date();
        await tx
          .update(wallets)
          .set({ balanceMinor: clearingWallet.balanceMinor - amountMinor, updatedAt: at })
          .where(eq(wallets.id, clearingWallet.id));
        await tx
          .update(wallets)
          .set({ balanceMinor: aliceWallet.balanceMinor + amountMinor, updatedAt: at })
          .where(eq(wallets.id, aliceWallet.id));
        await tx.insert(auditLogs).values({
          actorUserId: aliceId,
          action: "ledger.posted",
          entityType: "ledger_transaction",
          entityId: posted.id,
          currency: "USD",
          amountMinor: null,
          meta: { kind: "topup", idempotencyKey: topupKey, seed: "transfers" },
        });
      });
    }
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
}
