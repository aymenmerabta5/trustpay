import { and, eq } from "drizzle-orm";
import { jobDefinitions, merchants, recurringPayments, wallets } from "../schema/index";
import type { SeedContext } from "./index";

/**
 * A07 demo seed (idempotent): the recurring/escrow job definitions the
 * integrator's worker must register (see services/lifecycle/jobs.ts), a
 * demo merchant row for the seeded merchant persona (A06 owns the full
 * merchant surface; this row is created only when absent so recurring
 * payments work out of the box), and one active $12.00/month recurring
 * payment from alice (next run 30 days out — no money moves at seed time).
 */
export async function seedLifecycle(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const now = ctx.now();
  const aliceId = "trustpay_alice";
  const merchantOwnerId = "trustpay_merchant";

  for (const definition of [
    { id: "trustpay_recurring_run", type: "trustpay.recurring_run", defaultMaxAttempts: 5 },
    { id: "trustpay_recurring_sweep", type: "trustpay.recurring_sweep", defaultMaxAttempts: 3 },
    { id: "trustpay_escrow_release", type: "trustpay.escrow_release", defaultMaxAttempts: 5 },
  ]) {
    const [existingJob] = await db
      .select({ id: jobDefinitions.id })
      .from(jobDefinitions)
      .where(eq(jobDefinitions.type, definition.type))
      .limit(1);
    if (!existingJob) {
      await db.insert(jobDefinitions).values({
        id: definition.id,
        type: definition.type,
        enabled: true,
        defaultMaxAttempts: definition.defaultMaxAttempts,
      });
    }
  }

  const [payoutWallet] = await db
    .select({ id: wallets.id })
    .from(wallets)
    .where(
      and(
        eq(wallets.ownerUserId, merchantOwnerId),
        eq(wallets.kind, "user"),
        eq(wallets.currency, "USD"),
      ),
    )
    .limit(1);

  const [existingMerchant] = await db
    .select({ id: merchants.id })
    .from(merchants)
    .where(eq(merchants.ownerUserId, merchantOwnerId))
    .limit(1);
  let merchantId = existingMerchant?.id ?? null;
  if (!merchantId) {
    const [inserted] = await db
      .insert(merchants)
      .values({
        ownerUserId: merchantOwnerId,
        businessName: "Meridian Store",
        slug: "meridian-store",
        email: "merchant@trustpay.test",
        currency: "USD",
        status: "active",
        feeBps: 290,
        feeFixedMinor: 30,
        payoutWalletId: payoutWallet?.id ?? null,
      })
      .onConflictDoNothing({ target: merchants.slug })
      .returning({ id: merchants.id });
    merchantId = inserted?.id ?? null;
    if (!merchantId) {
      const [bySlug] = await db
        .select({ id: merchants.id })
        .from(merchants)
        .where(eq(merchants.slug, "meridian-store"))
        .limit(1);
      merchantId = bySlug?.id ?? null;
    }
  }
  if (!merchantId) return;

  await db
    .insert(recurringPayments)
    .values({
      payerUserId: aliceId,
      merchantId,
      currency: "USD",
      amountMinor: 1200,
      feeMinor: 64, // floor(1200 * 290 / 10000) = 34 + 30 fixed
      feeBpsSnapshot: 290,
      interval: "month",
      status: "active",
      nextRunAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      idempotencyKey: "seed:lifecycle:recurring:alice-meridian-12",
      meta: { runs: [] },
    })
    .onConflictDoNothing({ target: recurringPayments.idempotencyKey });
}
