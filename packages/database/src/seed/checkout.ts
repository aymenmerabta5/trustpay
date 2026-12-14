import { and, eq } from "drizzle-orm";
import { merchants, paymentLinks, wallets } from "../schema/index";
import type { SeedContext } from "./index";

/**
 * A05 demo data (idempotent): the seeded merchant persona gets an active
 * merchant row at the frozen default fee (290 bps + 30), a reusable $50
 * hoodie payment link, and a one-time $25 gift-card link. Link mode is
 * encoded in the slug suffix (`-reusable` / `-once`); the slug is the
 * shareable token behind `/pay/<token>` and QR codes. A06 owns the
 * merchant service and may seed the same merchant row — conflicts are
 * skipped, never duplicated.
 */
export async function seedCheckout(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const merchantUserId = "trustpay_merchant";

  const [merchantWallet] = await db
    .select({ id: wallets.id })
    .from(wallets)
    .where(
      and(
        eq(wallets.ownerUserId, merchantUserId),
        eq(wallets.currency, "USD"),
        eq(wallets.kind, "user"),
      ),
    )
    .limit(1);

  await db
    .insert(merchants)
    .values({
      ownerUserId: merchantUserId,
      businessName: "Meridian Store",
      slug: "meridian-store",
      email: "merchant@trustpay.test",
      currency: "USD",
      status: "active",
      feeBps: 290,
      feeFixedMinor: 30,
      payoutWalletId: merchantWallet?.id ?? null,
    })
    .onConflictDoNothing();

  const [merchant] = await db
    .select({ id: merchants.id, payoutWalletId: merchants.payoutWalletId })
    .from(merchants)
    .where(eq(merchants.slug, "meridian-store"))
    .limit(1);
  if (!merchant) return;

  if (!merchant.payoutWalletId && merchantWallet) {
    await db
      .update(merchants)
      .set({ payoutWalletId: merchantWallet.id })
      .where(eq(merchants.id, merchant.id));
  }

  const links = [
    {
      slug: "meridian-hoodie-reusable",
      title: "Meridian Hoodie",
      description: "Reusable demo payment link ($50.00, simulated).",
      amountMinor: 5000,
    },
    {
      slug: "meridian-gift-card-once",
      title: "Meridian Gift Card",
      description: "One-time demo payment link ($25.00, simulated).",
      amountMinor: 2500,
    },
  ] as const;

  for (const link of links) {
    await db
      .insert(paymentLinks)
      .values({
        merchantId: merchant.id,
        createdByUserId: merchantUserId,
        slug: link.slug,
        title: link.title,
        description: link.description,
        currency: "USD",
        amountMinor: link.amountMinor,
        status: "active",
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      })
      .onConflictDoNothing({ target: paymentLinks.slug });
  }
}
