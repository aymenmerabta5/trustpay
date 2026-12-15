import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  combineCheckoutGate,
  computeCheckoutFee,
  encodeLinkSlug,
  parseCheckoutToken,
  parseLinkSlugMode,
} from "../src/checkout/pure";

// Pure policy runs everywhere: `bun test packages/services/tests/checkout.test.ts`.
// The DB-gated suite loads `@repo/database` + services lazily and self-skips
// when no local database is configured. Run it for real with:
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/checkout.test.ts
// All fixtures are throwaway users/wallets/merchants with unique labels and
// idempotency prefixes; seeded demo wallets/history are never touched.

describe("checkout pure policy", () => {
  it("computes merchant fees to the minor unit (290bps + 30 default)", () => {
    expect(computeCheckoutFee({ amountMinor: 5000 })).toEqual({ feeMinor: 175, netMinor: 4825 });
    expect(computeCheckoutFee({ amountMinor: 10_000 })).toEqual({
      feeMinor: 320,
      netMinor: 9680,
    });
    // Ceil on the bps part: 3333 * 290 / 10000 = 96.657 -> 97, + 30 = 127.
    expect(computeCheckoutFee({ amountMinor: 3333 })).toEqual({ feeMinor: 127, netMinor: 3206 });
    expect(computeCheckoutFee({ amountMinor: 5000, feeBps: 100, feeFixedMinor: 10 })).toEqual({
      feeMinor: 60,
      netMinor: 4940,
    });
    // The fee never consumes the whole checkout.
    expect(computeCheckoutFee({ amountMinor: 10 })).toEqual({ feeMinor: 9, netMinor: 1 });
  });

  it("encodes one-time mode in the slug suffix and parses legacy slugs as reusable", () => {
    expect(encodeLinkSlug("Hoodie Sale", true)).toBe("hoodie-sale-once");
    expect(encodeLinkSlug("hoodie-sale-once", false)).toBe("hoodie-sale-reusable");
    expect(parseLinkSlugMode("hoodie-sale-once")).toEqual({ oneTime: true });
    expect(parseLinkSlugMode("hoodie-sale-reusable")).toEqual({ oneTime: false });
    expect(parseLinkSlugMode("legacy-slug")).toEqual({ oneTime: false });
  });

  it("extracts tokens from bare tokens, paths and pasted URLs; rejects tampered values", () => {
    expect(parseCheckoutToken("meridian-hoodie-reusable")).toBe("meridian-hoodie-reusable");
    expect(parseCheckoutToken("https://pay.example.test/pay/meridian-hoodie-reusable?x=1")).toBe(
      "meridian-hoodie-reusable",
    );
    expect(parseCheckoutToken("trustpay://pay/meridian-hoodie-reusable")).toBe(
      "meridian-hoodie-reusable",
    );
    expect(parseCheckoutToken("/pay/meridian-hoodie-reusable")).toBe("meridian-hoodie-reusable");
    expect(parseCheckoutToken("not a token!!")).toBeNull();
    expect(parseCheckoutToken("../../etc/passwd")).toBeNull();
    expect(parseCheckoutToken("")).toBeNull();
  });

  it("combines the rules gate with the fraud detector, never lowering severity", () => {
    expect(combineCheckoutGate({ risk: "allow", fraudAction: "approve" })).toBe("allow");
    expect(combineCheckoutGate({ risk: "allow", fraudAction: "challenge" })).toBe("challenge");
    expect(combineCheckoutGate({ risk: "allow", fraudAction: "hold" })).toBe("hold");
    expect(combineCheckoutGate({ risk: "allow", fraudAction: "block" })).toBe("block");
    // A detector review still buys step-up.
    expect(combineCheckoutGate({ risk: "allow", fraudDecision: "review" })).toBe("challenge");
    // A rules block is never lowered by a detector approval.
    expect(combineCheckoutGate({ risk: "block", fraudAction: "approve" })).toBe("block");
    expect(combineCheckoutGate({ risk: "challenge", fraudAction: "hold" })).toBe("hold");
  });
});

type DbModule = typeof import("@repo/database");
type LedgerModule = typeof import("../src/ledger/service");
type CheckoutModule = typeof import("../src/checkout/service");
type AdaptersModule = typeof import("../src/checkout/adapters");

let dbModule: DbModule | null = null;
let ledgerModule: LedgerModule | null = null;
let checkoutModule: CheckoutModule | null = null;
let adaptersModule: AdaptersModule | null = null;

const RUN = `t${Date.now()}${Math.floor(Math.random() * 1000)}`;
const PAYER = `test_checkout_payer_${RUN}`;
const MERCHANT_OWNER = `test_checkout_merchant_${RUN}`;
const OTHER = `test_checkout_other_${RUN}`;
const testUsers = [PAYER, MERCHANT_OWNER, OTHER];
const createdWalletIds: string[] = [];
let merchantId: string | null = null;
const notifications: Array<{ userId: string; kind: string }> = [];
const publishedEvents: Array<{ type: string; userId: string }> = [];

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    ledgerModule = (await import("../src/ledger/service")) as LedgerModule;
    checkoutModule = (await import("../src/checkout/service")) as CheckoutModule;
    adaptersModule = (await import("../src/checkout/adapters")) as AdaptersModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    ledgerModule = null;
    checkoutModule = null;
    adaptersModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { and, eq, inArray, like, or } = await import("drizzle-orm");
  const {
    checkoutSessions,
    invoices,
    ledgerTransactions,
    merchants,
    paymentLinks,
    userProfiles,
    users,
    walletHolds,
    wallets,
  } = dbModule;

  // FK-safe cleanup of throwaway rows only, in dependency order.
  const sessionRows = merchantId
    ? await dbModule.db
        .select({ id: checkoutSessions.id })
        .from(checkoutSessions)
        .where(eq(checkoutSessions.merchantId, merchantId))
    : [];
  const sessionIds = sessionRows.map((r) => r.id);

  if (merchantId) {
    await dbModule.db.delete(invoices).where(eq(invoices.merchantId, merchantId));
  }
  if (sessionIds.length > 0) {
    await dbModule.db.delete(walletHolds).where(
      inArray(
        walletHolds.idempotencyKey,
        sessionIds.map((id) => `checkout-hold:${id}`),
      ),
    );
  }
  if (createdWalletIds.length > 0) {
    await dbModule.db.delete(walletHolds).where(inArray(walletHolds.walletId, createdWalletIds));
  }
  if (merchantId) {
    await dbModule.db.delete(checkoutSessions).where(eq(checkoutSessions.merchantId, merchantId));
    await dbModule.db.delete(paymentLinks).where(eq(paymentLinks.merchantId, merchantId));
  }
  await dbModule.db
    .delete(ledgerTransactions)
    .where(like(ledgerTransactions.idempotencyKey, `test-checkout-${RUN}-%`));
  if (sessionIds.length > 0) {
    await dbModule.db.delete(ledgerTransactions).where(
      or(
        inArray(
          ledgerTransactions.idempotencyKey,
          sessionIds.map((id) => `checkout:${id}`),
        ),
        inArray(ledgerTransactions.referenceId, sessionIds),
      ),
    );
  }
  if (merchantId) {
    await dbModule.db.delete(merchants).where(eq(merchants.id, merchantId));
  }
  if (createdWalletIds.length > 0) {
    await dbModule.db.delete(wallets).where(inArray(wallets.id, createdWalletIds));
  }
  await dbModule.db.delete(userProfiles).where(inArray(userProfiles.userId, testUsers));
  await dbModule.db.delete(users).where(inArray(users.id, testUsers));
  void and;
});

interface Harness {
  service: ReturnType<CheckoutModule["createCheckoutService"]>;
  ledger: ReturnType<LedgerModule["createLedgerService"]>;
  payerUsd: string;
  merchantUsd: string;
  otherUsd: string;
  clearingUsd: string;
  feeUsd: string;
  merchantId: string;
}

let fundCounter = 0;

async function setup(
  riskDecision: "allow" | "challenge-unless-stepup" | "hold" | "block",
): Promise<Harness> {
  const { db, merchants, paymentLinks, userProfiles, users, wallets } = dbModule!;
  const { and, eq, sql } = await import("drizzle-orm");
  const ledger = ledgerModule!.createLedgerService();
  const risk =
    riskDecision === "allow"
      ? { evaluate: async () => ({ decision: "allow" as const, score: 0, ruleHits: [] }) }
      : riskDecision === "block"
        ? { evaluate: async () => ({ decision: "block" as const, score: 0, ruleHits: [] }) }
        : riskDecision === "hold"
          ? { evaluate: async () => ({ decision: "hold" as const, score: 0, ruleHits: [] }) }
          : {
              evaluate: async (req: { meta?: Readonly<Record<string, unknown>> }) => ({
                decision:
                  req.meta?.stepUpCompleted === true ? ("allow" as const) : ("challenge" as const),
                score: 0,
                ruleHits: [],
              }),
            };

  const ensureUser = async (id: string, username: string) => {
    await db
      .insert(users)
      .values({ id, name: username, email: `${id}@trustpay.test`, emailVerified: true })
      .onConflictDoNothing();
    await db
      .insert(userProfiles)
      .values({ userId: id, username, displayName: username })
      .onConflictDoNothing();
  };
  await ensureUser(PAYER, `payer${RUN}`);
  await ensureUser(MERCHANT_OWNER, `merchant${RUN}`);
  await ensureUser(OTHER, `other${RUN}`);

  const makeWallet = async (values: {
    ownerUserId: string | null;
    kind: string;
    systemKind?: string;
    label: string;
    currency: string;
  }): Promise<string> => {
    const [existing] = await db
      .select({ id: wallets.id })
      .from(wallets)
      .where(
        and(
          values.ownerUserId
            ? eq(wallets.ownerUserId, values.ownerUserId)
            : sql`${wallets.ownerUserId} is null`,
          eq(wallets.currency, values.currency),
          eq(wallets.label, values.label),
        ),
      )
      .limit(1);
    if (existing) return existing.id;
    const [row] = await db
      .insert(wallets)
      .values({ ...values, balanceMinor: 0, heldMinor: 0, status: "active" })
      .returning({ id: wallets.id });
    createdWalletIds.push(row!.id);
    return row!.id;
  };

  const payerUsd = await makeWallet({
    ownerUserId: PAYER,
    kind: "user",
    label: `test checkout payer USD ${RUN}`,
    currency: "USD",
  });
  const merchantUsd = await makeWallet({
    ownerUserId: MERCHANT_OWNER,
    kind: "user",
    label: `test checkout merchant USD ${RUN}`,
    currency: "USD",
  });
  const otherUsd = await makeWallet({
    ownerUserId: OTHER,
    kind: "user",
    label: `test checkout other USD ${RUN}`,
    currency: "USD",
  });
  const clearingUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "clearing",
    label: `test checkout clearing USD ${RUN}`,
    currency: "USD",
  });
  const feeUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "fee_revenue",
    label: `test checkout fee USD ${RUN}`,
    currency: "USD",
  });

  if (!merchantId) {
    const [existingMerchant] = await db
      .select({ id: merchants.id })
      .from(merchants)
      .where(eq(merchants.ownerUserId, MERCHANT_OWNER))
      .limit(1);
    if (existingMerchant) {
      merchantId = existingMerchant.id;
    } else {
      const slug = `test-checkout-merchant-${RUN}`;
      const [row] = await db
        .insert(merchants)
        .values({
          ownerUserId: MERCHANT_OWNER,
          businessName: "Test Checkout Store",
          slug,
          email: `${MERCHANT_OWNER}@trustpay.test`,
          currency: "USD",
          status: "active",
          feeBps: 290,
          feeFixedMinor: 30,
          payoutWalletId: merchantUsd,
        })
        .onConflictDoNothing()
        .returning({ id: merchants.id });
      merchantId = row?.id ?? null;
      if (!merchantId) {
        const [found] = await db
          .select({ id: merchants.id })
          .from(merchants)
          .where(eq(merchants.slug, slug))
          .limit(1);
        merchantId = found?.id ?? null;
      }
      void paymentLinks;
    }
  }

  const realDirectory = adaptersModule!.createDrizzleCheckoutDirectory(db);
  const directory = {
    ...realDirectory,
    // Force fee postings to this suite's throwaway wallet; seeded system
    // wallets are never touched.
    findSystemWalletId: async (systemKind: string, currency: string) =>
      systemKind === "fee_revenue" && currency === "USD"
        ? feeUsd
        : await realDirectory.findSystemWalletId(systemKind, currency),
  };

  const service = checkoutModule!.createCheckoutService({
    database: db,
    ledger: ledger as never,
    risk: risk as never,
    audit: ledger,
    directory,
    notifier: {
      async publishToUser(input) {
        notifications.push({ userId: input.userId, kind: input.kind });
      },
    },
    events: {
      async publishPaymentEvent(event) {
        publishedEvents.push({ type: event.type, userId: event.userId });
      },
    },
  });
  return {
    service,
    ledger,
    payerUsd,
    merchantUsd,
    otherUsd,
    clearingUsd,
    feeUsd,
    merchantId: merchantId!,
  };
}

async function fund(h: Harness, amountMinor: number): Promise<void> {
  fundCounter += 1;
  await h.ledger.postTransaction({
    kind: "topup",
    currency: "USD",
    idempotencyKey: `test-checkout-${RUN}-topup-${fundCounter}`,
    entries: [
      { walletId: h.clearingUsd, amountMinor: -amountMinor, currency: "USD" },
      { walletId: h.payerUsd, amountMinor, currency: "USD" },
    ],
  });
}

const merchantActor = { userId: MERCHANT_OWNER };
const payerActor = { userId: PAYER };
const otherActor = { userId: OTHER };

describe("checkout DB flows (local dev database)", () => {
  it("pays a reusable link end to end: fee split, invoice, event, replay-safe", async () => {
    if (!dbModule) return;
    const h = await setup("allow");
    await fund(h, 100_000);

    const link = await h.service.createPaymentLink(merchantActor, {
      title: "Test Hoodie",
      amountMinor: 5000,
      currency: "USD",
      slug: `hoodie-${RUN}`,
    });
    expect(link.oneTime).toBe(false);
    expect(link.token).toBe(link.slug);
    expect(link.slug).toBe(`hoodie-${RUN}-reusable`);

    // Ownership: another user cannot mutate the link.
    await expect(
      h.service.updatePaymentLink(otherActor, link.id, { title: "Hijacked" }),
    ).rejects.toMatchObject({ code: "CHECKOUT_FORBIDDEN" });
    await expect(h.service.deactivatePaymentLink(otherActor, link.id)).rejects.toMatchObject({
      code: "CHECKOUT_FORBIDDEN",
    });

    const session = await h.service.createCheckoutSession(payerActor, {
      paymentLinkId: link.slug,
      currency: "USD",
    });
    expect(session.status).toBe("pending");
    expect(session.amountMinor).toBe(5000);
    expect(session.feeMinor).toBe(175);
    expect(session.netMinor).toBe(4825);
    expect(session.merchantSlug).toBeTruthy();

    // Ownership: a third party cannot read the payer's session.
    await expect(h.service.getCheckoutSession(otherActor, session.id)).rejects.toMatchObject({
      code: "CHECKOUT_FORBIDDEN",
    });
    expect((await h.service.getCheckoutSession(merchantActor, session.id)).id).toBe(session.id);

    const payerBefore = (await h.ledger.getBalance(h.payerUsd)).balanceMinor;
    const merchantBefore = (await h.ledger.getBalance(h.merchantUsd)).balanceMinor;
    const feeBefore = (await h.ledger.getBalance(h.feeUsd)).balanceMinor;
    const eventsBefore = publishedEvents.length;

    const paid = await h.service.payCheckoutSession(payerActor, {
      sessionId: session.id,
      idempotencyKey: `test-checkout-${RUN}-pay-happy`,
    });
    expect(paid.session.status).toBe("completed");
    expect(paid.ledgerTransactionId).toBeTruthy();
    expect(paid.invoiceId).toBeTruthy();
    expect((await h.ledger.getBalance(h.payerUsd)).balanceMinor).toBe(payerBefore - 5000);
    expect((await h.ledger.getBalance(h.merchantUsd)).balanceMinor).toBe(merchantBefore + 4825);
    expect((await h.ledger.getBalance(h.feeUsd)).balanceMinor).toBe(feeBefore + 175);
    expect(publishedEvents.slice(eventsBefore)).toEqual([
      { type: "payment.completed", userId: MERCHANT_OWNER },
    ]);
    // Scoped invariant: this checkout's journal sums to zero. (A global
    // reconcile assert would race other suites sharing this database.)
    const { ledgerEntries } = dbModule!;
    const { eq } = await import("drizzle-orm");
    const postedEntries = await dbModule!.db
      .select({ amountMinor: ledgerEntries.amountMinor })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.transactionId, paid.ledgerTransactionId!));
    expect(postedEntries.reduce((sum, e) => sum + e.amountMinor, 0)).toBe(0);
    expect(postedEntries).toHaveLength(3);

    // Double-pay impossible: same key replays, different key conflicts.
    const replay = await h.service.payCheckoutSession(payerActor, {
      sessionId: session.id,
      idempotencyKey: `test-checkout-${RUN}-pay-happy`,
    });
    expect(replay.ledgerTransactionId).toBe(paid.ledgerTransactionId);
    await expect(
      h.service.payCheckoutSession(otherActor, {
        sessionId: session.id,
        idempotencyKey: `test-checkout-${RUN}-pay-again`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_ALREADY_PAID" });
    expect((await h.ledger.getBalance(h.merchantUsd)).balanceMinor).toBe(merchantBefore + 4825);

    // Buyer invoice data is owner-checked and matches the fee snapshot.
    const invoice = await h.service.getCheckoutInvoice(payerActor, paid.invoiceId!);
    expect(invoice.amountMinor).toBe(5000);
    expect(invoice.feeMinor).toBe(175);
    expect(invoice.netMinor).toBe(4825);
    expect(invoice.number.startsWith("INV-")).toBe(true);
    expect(invoice.checkoutSessionId).toBe(session.id);
    await expect(h.service.getCheckoutInvoice(otherActor, paid.invoiceId!)).rejects.toMatchObject({
      code: "CHECKOUT_FORBIDDEN",
    });
  });

  it("consumes one-time links and rejects expired links and sessions", async () => {
    if (!dbModule) return;
    const h = await setup("allow");

    const onceLink = await h.service.createPaymentLink(merchantActor, {
      title: "Test Gift Card",
      amountMinor: 1000,
      currency: "USD",
      slug: `gift-${RUN}`,
      oneTime: true,
    });
    expect(onceLink.oneTime).toBe(true);
    expect(onceLink.slug).toBe(`gift-${RUN}-once`);

    const first = await h.service.createCheckoutSession(payerActor, {
      paymentLinkId: onceLink.slug,
      currency: "USD",
    });
    const second = await h.service.createCheckoutSession(payerActor, {
      paymentLinkId: onceLink.slug,
      currency: "USD",
    });
    const paidFirst = await h.service.payCheckoutSession(payerActor, {
      sessionId: first.id,
      idempotencyKey: `test-checkout-${RUN}-pay-once`,
    });
    expect(paidFirst.session.status).toBe("completed");
    expect((await h.service.getPaymentLink(payerActor, onceLink.id)).status).toBe("inactive");
    await expect(
      h.service.payCheckoutSession(payerActor, {
        sessionId: second.id,
        idempotencyKey: `test-checkout-${RUN}-pay-once-2`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_LINK_CONSUMED" });
    await expect(
      h.service.createCheckoutSession(payerActor, {
        paymentLinkId: onceLink.slug,
        currency: "USD",
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_LINK_INACTIVE" });

    const expiredLink = await h.service.createPaymentLink(merchantActor, {
      title: "Expired Test Link",
      amountMinor: 500,
      currency: "USD",
      slug: `expired-${RUN}`,
      expiresAt: new Date(Date.now() - 60_000),
    });
    await expect(
      h.service.createCheckoutSession(payerActor, {
        paymentLinkId: expiredLink.slug,
        currency: "USD",
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_LINK_EXPIRED" });

    const stale = await h.service.createCheckoutSession(payerActor, {
      merchantId: h.merchantId,
      amountMinor: 500,
      currency: "USD",
    });
    const { checkoutSessions } = dbModule;
    const { eq } = await import("drizzle-orm");
    await dbModule.db
      .update(checkoutSessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(checkoutSessions.id, stale.id));
    expect((await h.service.getCheckoutSession(payerActor, stale.id)).status).toBe("expired");
    await expect(
      h.service.payCheckoutSession(payerActor, {
        sessionId: stale.id,
        idempotencyKey: `test-checkout-${RUN}-pay-stale`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_SESSION_EXPIRED" });
  });

  it("honors challenge, hold and block risk branches before money moves", async () => {
    if (!dbModule) return;

    const challengeHarness = await setup("challenge-unless-stepup");
    const challengeLink = await challengeHarness.service.createPaymentLink(merchantActor, {
      title: "Challenge Test",
      amountMinor: 700,
      currency: "USD",
      slug: `challenge-${RUN}`,
    });
    const challengeSession = await challengeHarness.service.createCheckoutSession(payerActor, {
      paymentLinkId: challengeLink.slug,
      currency: "USD",
    });
    await expect(
      challengeHarness.service.payCheckoutSession(payerActor, {
        sessionId: challengeSession.id,
        idempotencyKey: `test-checkout-${RUN}-pay-challenge`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_CHALLENGE_REQUIRED" });
    const challengedView = await challengeHarness.service.getCheckoutSession(
      payerActor,
      challengeSession.id,
    );
    expect(challengedView.status).toBe("pending");
    expect(challengedView.challengeRequired).toBe(true);
    const resumed = await challengeHarness.service.payCheckoutSession(payerActor, {
      sessionId: challengeSession.id,
      idempotencyKey: `test-checkout-${RUN}-pay-challenge`,
      stepUpCompleted: true,
    });
    expect(resumed.session.status).toBe("completed");

    const holdHarness = await setup("hold");
    const holdLink = await holdHarness.service.createPaymentLink(merchantActor, {
      title: "Hold Test",
      amountMinor: 900,
      currency: "USD",
      slug: `hold-${RUN}`,
    });
    const holdSession = await holdHarness.service.createCheckoutSession(payerActor, {
      paymentLinkId: holdLink.slug,
      currency: "USD",
    });
    const payerBeforeHold = await holdHarness.ledger.getBalance(holdHarness.payerUsd);
    await expect(
      holdHarness.service.payCheckoutSession(payerActor, {
        sessionId: holdSession.id,
        idempotencyKey: `test-checkout-${RUN}-pay-hold`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_PAYMENT_HELD" });
    const heldView = await holdHarness.service.getCheckoutSession(payerActor, holdSession.id);
    expect(heldView.status).toBe("held");
    expect(heldView.holdId).toBeTruthy();
    const payerAfterHold = await holdHarness.ledger.getBalance(holdHarness.payerUsd);
    expect(payerAfterHold.balanceMinor).toBe(payerBeforeHold.balanceMinor);
    expect(payerAfterHold.heldMinor).toBe(payerBeforeHold.heldMinor + 900);
    await expect(
      holdHarness.service.payCheckoutSession(payerActor, {
        sessionId: holdSession.id,
        idempotencyKey: `test-checkout-${RUN}-pay-hold`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_PAYMENT_HELD" });
    expect((await holdHarness.ledger.getBalance(holdHarness.payerUsd)).heldMinor).toBe(
      payerBeforeHold.heldMinor + 900,
    );

    const blockHarness = await setup("block");
    const blockLink = await blockHarness.service.createPaymentLink(merchantActor, {
      title: "Block Test",
      amountMinor: 400,
      currency: "USD",
      slug: `block-${RUN}`,
    });
    const blockSession = await blockHarness.service.createCheckoutSession(payerActor, {
      paymentLinkId: blockLink.slug,
      currency: "USD",
    });
    const merchantBeforeBlock = (await blockHarness.ledger.getBalance(blockHarness.merchantUsd))
      .balanceMinor;
    await expect(
      blockHarness.service.payCheckoutSession(payerActor, {
        sessionId: blockSession.id,
        idempotencyKey: `test-checkout-${RUN}-pay-block`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_RISK_BLOCKED" });
    expect(
      (await blockHarness.service.getCheckoutSession(payerActor, blockSession.id)).status,
    ).toBe("failed");
    expect((await blockHarness.ledger.getBalance(blockHarness.merchantUsd)).balanceMinor).toBe(
      merchantBeforeBlock,
    );
    await expect(
      blockHarness.service.payCheckoutSession(payerActor, {
        sessionId: blockSession.id,
        idempotencyKey: `test-checkout-${RUN}-pay-block`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_RISK_BLOCKED" });
  });

  it("rejects tampered tokens, self-payment and insufficient funds; captures guest email", async () => {
    if (!dbModule) return;
    const h = await setup("allow");

    await expect(h.service.getPaymentLink(null, `hoodie-${RUN}-tampered`)).rejects.toMatchObject({
      code: "CHECKOUT_LINK_NOT_FOUND",
    });
    await expect(
      h.service.createCheckoutSession(null, {
        paymentLinkId: `forged-${RUN}-token`,
        currency: "USD",
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_LINK_NOT_FOUND" });
    await expect(
      h.service.getCheckoutSession(payerActor, "00000000-0000-0000-0000-000000000000"),
    ).rejects.toMatchObject({ code: "CHECKOUT_SESSION_NOT_FOUND" });
    await expect(
      h.service.getCheckoutSession(payerActor, "tampered-token-value"),
    ).rejects.toMatchObject({
      code: "CHECKOUT_SESSION_NOT_FOUND",
    });

    const guestLink = await h.service.createPaymentLink(merchantActor, {
      title: "Guest Test",
      amountMinor: 1200,
      currency: "USD",
      slug: `guest-${RUN}`,
    });
    const guestSession = await h.service.createCheckoutSession(null, {
      paymentLinkId: guestLink.slug,
      currency: "USD",
      guestEmail: "GuestBuyer@Example.Test",
    });
    expect(guestSession.payerUserId).toBeNull();
    expect(guestSession.guestEmail).toBe("guestbuyer@example.test");
    const guestPaid = await h.service.payCheckoutSession(payerActor, {
      sessionId: guestSession.id,
      idempotencyKey: `test-checkout-${RUN}-pay-guest`,
    });
    const guestInvoice = await h.service.getCheckoutInvoice(payerActor, guestPaid.invoiceId!);
    expect(guestInvoice.payerEmail).toBe("guestbuyer@example.test");

    const selfSession = await h.service.createCheckoutSession(merchantActor, {
      merchantId: h.merchantId,
      amountMinor: 300,
      currency: "USD",
    });
    await expect(
      h.service.payCheckoutSession(merchantActor, {
        sessionId: selfSession.id,
        idempotencyKey: `test-checkout-${RUN}-pay-self`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_SELF_PAYMENT" });

    const poorSession = await h.service.createCheckoutSession(otherActor, {
      merchantId: h.merchantId,
      amountMinor: 1000,
      currency: "USD",
    });
    await expect(
      h.service.payCheckoutSession(otherActor, {
        sessionId: poorSession.id,
        idempotencyKey: `test-checkout-${RUN}-pay-poor`,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_INSUFFICIENT_FUNDS" });
    expect((await h.service.getCheckoutSession(otherActor, poorSession.id)).status).toBe("pending");
  });
});
