import { and, eq } from "drizzle-orm";
import { invoices, merchants, paymentLinks, products, wallets } from "../schema/index";
import type { SeedContext } from "./index";

/**
 * A06 demo seed (idempotent): the seeded `merchant@trustpay.test` user
 * (base.ts) gets an active Meridian merchant profile, a "Nimbus" product
 * with its A05 payment link (`/pay/product-<id>`, slug convention shared
 * with the merchant service), and one issued (unpaid) invoice to alice.
 * No money moves in seed data — balances stay whatever the ledger has.
 *
 * Fee split mirrors the merchant service formula (290 bps + 30 fixed):
 * ceil(4900 * 290 / 10000) + 30 = 143 + 30 = 173, net 4727.
 */
const MERCHANT_OWNER_ID = "trustpay_merchant";
const ALICE_ID = "trustpay_alice";
const NIMBUS_SKU = "NIMBUS-001";
const NIMBUS_PRICE_MINOR = 4900;
const INVOICE_NUMBER = "INV-000001";

export async function seedMerchant(ctx: SeedContext): Promise<void> {
  const { db } = ctx;

  const [merchantWallet] = await db
    .select()
    .from(wallets)
    .where(
      and(
        eq(wallets.ownerUserId, MERCHANT_OWNER_ID),
        eq(wallets.kind, "user"),
        eq(wallets.currency, "USD"),
      ),
    )
    .limit(1);
  if (!merchantWallet) return;

  let merchantId: string;
  const [existingMerchant] = await db
    .select()
    .from(merchants)
    .where(eq(merchants.ownerUserId, MERCHANT_OWNER_ID))
    .limit(1);
  if (existingMerchant) {
    merchantId = existingMerchant.id;
    if (!existingMerchant.payoutWalletId) {
      await db
        .update(merchants)
        .set({ payoutWalletId: merchantWallet.id, updatedAt: ctx.now() })
        .where(eq(merchants.id, merchantId));
    }
  } else {
    const [inserted] = await db
      .insert(merchants)
      .values({
        ownerUserId: MERCHANT_OWNER_ID,
        businessName: "Meridian Store",
        slug: "meridian",
        email: "merchant@trustpay.test",
        currency: "USD",
        status: "active",
        feeBps: 290,
        feeFixedMinor: 30,
        payoutWalletId: merchantWallet.id,
      })
      .onConflictDoNothing({ target: merchants.ownerUserId })
      .returning();
    if (!inserted) return;
    merchantId = inserted.id;
  }

  let productId: string;
  const [existingProduct] = await db
    .select()
    .from(products)
    .where(and(eq(products.merchantId, merchantId), eq(products.sku, NIMBUS_SKU)))
    .limit(1);
  if (existingProduct) {
    productId = existingProduct.id;
  } else {
    const [inserted] = await db
      .insert(products)
      .values({
        merchantId,
        name: "Nimbus",
        description: "Meridian Nimbus — demo product",
        sku: NIMBUS_SKU,
        currency: "USD",
        priceMinor: NIMBUS_PRICE_MINOR,
        status: "active",
      })
      .onConflictDoNothing({ target: [products.merchantId, products.sku] })
      .returning();
    if (!inserted) return;
    productId = inserted.id;
  }

  const linkSlug = `product-${productId}`;
  await db
    .insert(paymentLinks)
    .values({
      merchantId,
      createdByUserId: MERCHANT_OWNER_ID,
      slug: linkSlug,
      title: "Nimbus",
      description: "Meridian Nimbus — demo product",
      currency: "USD",
      amountMinor: NIMBUS_PRICE_MINOR,
      status: "active",
    })
    .onConflictDoNothing({ target: paymentLinks.slug });

  const [existingInvoice] = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.merchantId, merchantId), eq(invoices.number, INVOICE_NUMBER)))
    .limit(1);
  if (!existingInvoice) {
    const feeMinor = 173;
    await db
      .insert(invoices)
      .values({
        merchantId,
        payerUserId: ALICE_ID,
        payerEmail: "alice@trustpay.test",
        number: INVOICE_NUMBER,
        currency: "USD",
        amountMinor: NIMBUS_PRICE_MINOR,
        feeMinor,
        netMinor: NIMBUS_PRICE_MINOR - feeMinor,
        taxMinor: 0,
        status: "issued",
        dueAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        idempotencyKey: "seed:merchant:invoice:INV-000001",
        meta: {
          seed: "merchant",
          productId,
          productSnapshot: {
            productId,
            name: "Nimbus",
            sku: NIMBUS_SKU,
            currency: "USD",
            priceMinor: NIMBUS_PRICE_MINOR,
          },
          paymentLinkSlug: linkSlug,
        },
      })
      .onConflictDoNothing({ target: [invoices.merchantId, invoices.number] });
  }
}
