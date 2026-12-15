import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  computeTransferFee,
  convertFxMinor,
  normalizeRecipientIdentifier,
} from "../src/transfers/pure";

// Pure policy runs everywhere: `bun test packages/services/tests/transfers.test.ts`.
// The DB-gated suite loads `@repo/database` + services lazily and self-skips
// when no local database is configured. Run it for real with:
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/transfers.test.ts

describe("transfers pure policy", () => {
  it("charges zero fee same-currency and applies the FX fee cross-currency", () => {
    expect(computeTransferFee({ amountMinor: 5000, currency: "USD" })).toEqual({
      feeMinor: 0,
      netMinor: 5000,
      isCrossCurrency: false,
    });
    expect(
      computeTransferFee({ amountMinor: 10_000, currency: "USD", recipientCurrency: "EUR" }),
    ).toEqual({ feeMinor: 100, netMinor: 9900, isCrossCurrency: true });
    // Fee floor applies to tiny amounts but never consumes the transfer.
    expect(
      computeTransferFee({ amountMinor: 100, currency: "USD", recipientCurrency: "EUR" }),
    ).toEqual({ feeMinor: 50, netMinor: 50, isCrossCurrency: true });
  });

  it("converts at the fixed simulated FX rates", () => {
    expect(convertFxMinor(9900, "USD", "EUR")).toBe(9108);
    expect(convertFxMinor(5000, "USD", "USD")).toBe(5000);
    // DZD is the reference currency of the simulated table.
    expect(convertFxMinor(134, "DZD", "USD")).toBe(1);
    expect(convertFxMinor(10_000, "USD", "DZD")).toBe(1_340_000);
    expect(convertFxMinor(14_565, "DZD", "EUR")).toBe(100);
    expect(convertFxMinor(100, "EUR", "DZD")).toBe(14_565);
    expect(() => convertFxMinor(100, "USD", "GBP")).toThrow();
  });

  it("normalizes username, email, phone and user-id identifiers", () => {
    expect(normalizeRecipientIdentifier("@Bob").kind).toBe("username");
    expect(normalizeRecipientIdentifier("@Bob").value).toBe("bob");
    expect(normalizeRecipientIdentifier("BOB@Example.Test").kind).toBe("email");
    expect(normalizeRecipientIdentifier("+1 555-0100").kind).toBe("phone");
    expect(normalizeRecipientIdentifier("trustpay_bob").kind).toBe("userId");
  });
});

type DbModule = typeof import("@repo/database");
type LedgerModule = typeof import("../src/ledger/service");
type TransfersModule = typeof import("../src/transfers/service");
type AdaptersModule = typeof import("../src/transfers/adapters");

let dbModule: DbModule | null = null;
let ledgerModule: LedgerModule | null = null;
let transfersModule: TransfersModule | null = null;
let adaptersModule: AdaptersModule | null = null;

const RUN = `t${Date.now()}`;
const SENDER = `test_transfers_sender_${RUN}`;
const RECIPIENT = `test_transfers_recipient_${RUN}`;
const BLOCKED = `test_transfers_blocked_${RUN}`;
const createdWalletIds: string[] = [];
const notifications: Array<{ userId: string; kind: string }> = [];

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    ledgerModule = (await import("../src/ledger/service")) as LedgerModule;
    transfersModule = (await import("../src/transfers/service")) as TransfersModule;
    adaptersModule = (await import("../src/transfers/adapters")) as AdaptersModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    ledgerModule = null;
    transfersModule = null;
    adaptersModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { sql } = await import("drizzle-orm");
  const {
    ledgerTransactions,
    paymentRequests,
    transfers,
    userProfiles,
    users,
    wallets,
    walletHolds,
  } = dbModule;
  const testUsers = [SENDER, RECIPIENT, BLOCKED];
  // Remove domain rows first (paid_transfer_id FK), then ledger rows
  // (entries cascade from transactions), holds, wallets, profiles, users.
  const { inArray, or } = await import("drizzle-orm");
  const testTransferRows = await dbModule.db
    .select({ id: transfers.id })
    .from(transfers)
    .where(
      or(inArray(transfers.senderUserId, testUsers), inArray(transfers.recipientUserId, testUsers)),
    );
  const testTransferIds = testTransferRows.map((r) => r.id);
  await dbModule.db
    .delete(paymentRequests)
    .where(
      or(
        inArray(paymentRequests.requesterUserId, testUsers),
        inArray(paymentRequests.payerUserId, testUsers),
      ),
    );
  await dbModule.db
    .delete(transfers)
    .where(
      or(inArray(transfers.senderUserId, testUsers), inArray(transfers.recipientUserId, testUsers)),
    );
  await dbModule.db
    .delete(ledgerTransactions)
    .where(sql`${ledgerTransactions.idempotencyKey} like 'test-transfers-%'`);
  if (testTransferIds.length > 0) {
    await dbModule.db
      .delete(ledgerTransactions)
      .where(inArray(ledgerTransactions.referenceId, testTransferIds));
  }
  // Escrow captures reference the hold id, not the transfer id.
  if (createdWalletIds.length > 0) {
    const { walletHolds: holdsTable } = dbModule;
    const holdRows = await dbModule.db
      .select({ id: holdsTable.id })
      .from(holdsTable)
      .where(inArray(holdsTable.walletId, createdWalletIds));
    const holdIds = holdRows.map((r) => r.id);
    if (holdIds.length > 0) {
      await dbModule.db
        .delete(ledgerTransactions)
        .where(inArray(ledgerTransactions.referenceId, holdIds));
    }
  }
  if (createdWalletIds.length > 0) {
    await dbModule.db.delete(walletHolds).where(inArray(walletHolds.walletId, createdWalletIds));
    await dbModule.db.delete(wallets).where(inArray(wallets.id, createdWalletIds));
  }
  await dbModule.db.delete(userProfiles).where(inArray(userProfiles.userId, testUsers));
  await dbModule.db.delete(users).where(inArray(users.id, testUsers));
});

interface Harness {
  service: ReturnType<TransfersModule["createTransfersService"]>;
  ledger: ReturnType<LedgerModule["createLedgerService"]>;
  senderUsd: string;
  recipientUsd: string;
  recipientEur: string;
  clearingUsd: string;
  clearingEur: string;
  feeUsd: string;
}

async function setup(
  riskDecision: "allow" | "challenge-unless-stepup" | "hold" | "block",
): Promise<Harness> {
  const { db, users, userProfiles, wallets } = dbModule!;
  const { eq, and, sql } = await import("drizzle-orm");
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

  // Idempotent-ish per-suite fixtures (beforeAll creates users once):
  const ensureUser = async (id: string, username: string, banned: boolean) => {
    await db
      .insert(users)
      .values({ id, name: username, email: `${id}@trustpay.test`, emailVerified: true, banned })
      .onConflictDoNothing();
    await db
      .insert(userProfiles)
      .values({ userId: id, username, displayName: username })
      .onConflictDoNothing();
  };
  await ensureUser(SENDER, `sender${RUN}`, false);
  await ensureUser(RECIPIENT, `recipient${RUN}`, false);
  await ensureUser(BLOCKED, `blocked${RUN}`, true);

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

  const senderUsd = await makeWallet({
    ownerUserId: SENDER,
    kind: "user",
    label: `test sender USD ${RUN}`,
    currency: "USD",
  });
  const recipientUsd = await makeWallet({
    ownerUserId: RECIPIENT,
    kind: "user",
    label: `test recipient USD ${RUN}`,
    currency: "USD",
  });
  const recipientEur = await makeWallet({
    ownerUserId: RECIPIENT,
    kind: "user",
    label: `test recipient EUR ${RUN}`,
    currency: "EUR",
  });
  const clearingUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "clearing",
    label: `test clearing USD ${RUN}`,
    currency: "USD",
  });
  const clearingEur = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "clearing",
    label: `test clearing EUR ${RUN}`,
    currency: "EUR",
  });
  const feeUsd = await makeWallet({
    ownerUserId: null,
    kind: "system",
    systemKind: "fee_revenue",
    label: `test fee USD ${RUN}`,
    currency: "USD",
  });

  const realDirectory = adaptersModule!.createDrizzleTransferDirectory(db);
  // Force system-wallet lookups to this suite's throwaway wallets so test
  // postings (and cleanup) never touch the seeded system wallets.
  const testSystemWallets: Record<string, string> = {
    "clearing:USD": clearingUsd,
    "clearing:EUR": clearingEur,
    "fee_revenue:USD": feeUsd,
  };
  const directory = {
    ...realDirectory,
    findSystemWalletId: async (systemKind: string, currency: string) =>
      testSystemWallets[`${systemKind}:${currency}`] ??
      (await realDirectory.findSystemWalletId(systemKind, currency)),
  };
  const service = transfersModule!.createTransfersService({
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
  });
  return {
    service,
    ledger,
    senderUsd,
    recipientUsd,
    recipientEur,
    clearingUsd,
    clearingEur,
    feeUsd,
  };
}

async function fund(h: Harness, amountMinor: number, key: string): Promise<void> {
  await h.ledger.postTransaction({
    kind: "topup",
    currency: "USD",
    idempotencyKey: key,
    entries: [
      { walletId: h.clearingUsd, amountMinor: -amountMinor, currency: "USD" },
      { walletId: h.senderUsd, amountMinor, currency: "USD" },
    ],
  });
}

describe("transfers DB flows (local dev database)", () => {
  it("completes alice->bob style $50 send and replays idempotently", async () => {
    if (!dbModule) return;
    const h = await setup("allow");
    await fund(h, 100_000, `test-transfers-topup-${RUN}-send`);
    const before = notifications.length;
    const sent = await h.service.sendTransfer(
      { userId: SENDER },
      {
        recipientIdentifier: `@recipient${RUN}`,
        amountMinor: 5000,
        currency: "USD",
        idempotencyKey: `test-transfers-send-${RUN}`,
        note: "Lunch",
      },
    );
    expect(sent.status).toBe("completed");
    expect(sent.feeMinor).toBe(0);
    expect((await h.ledger.getBalance(h.senderUsd)).balanceMinor).toBe(95_000);
    expect((await h.ledger.getBalance(h.recipientUsd)).balanceMinor).toBe(5000);
    expect(notifications.slice(before).map((n) => n.kind)).toContain("payment.received");

    const replay = await h.service.sendTransfer(
      { userId: SENDER },
      {
        recipientIdentifier: `@recipient${RUN}`,
        amountMinor: 5000,
        currency: "USD",
        idempotencyKey: `test-transfers-send-${RUN}`,
      },
    );
    expect(replay.id).toBe(sent.id);
    expect((await h.ledger.getBalance(h.senderUsd)).balanceMinor).toBe(95_000);
  });

  it("rejects self-send, blocked recipient, unknown recipient and overdraft", async () => {
    if (!dbModule) return;
    const h = await setup("allow");
    await expect(
      h.service.sendTransfer(
        { userId: SENDER },
        {
          recipientIdentifier: `@sender${RUN}`,
          amountMinor: 100,
          currency: "USD",
          idempotencyKey: `test-transfers-self-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "TRANSFER_SELF_TRANSFER" });
    await expect(
      h.service.sendTransfer(
        { userId: SENDER },
        {
          recipientIdentifier: `@blocked${RUN}`,
          amountMinor: 100,
          currency: "USD",
          idempotencyKey: `test-transfers-blocked-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "TRANSFER_RECIPIENT_BLOCKED" });
    await expect(
      h.service.sendTransfer(
        { userId: SENDER },
        {
          recipientIdentifier: "@nosuchperson",
          amountMinor: 100,
          currency: "USD",
          idempotencyKey: `test-transfers-unknown-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "TRANSFER_RECIPIENT_NOT_FOUND" });
    await expect(
      h.service.sendTransfer(
        { userId: SENDER },
        {
          recipientIdentifier: `@recipient${RUN}`,
          amountMinor: 999_000_000,
          currency: "USD",
          idempotencyKey: `test-transfers-overdraft-${RUN}`,
        },
      ),
    ).rejects.toMatchObject({ code: "TRANSFER_INSUFFICIENT_FUNDS" });
  });

  it("freezes funds on a risk hold and completes after step-up challenge resume", async () => {
    if (!dbModule) return;
    const holdHarness = await setup("hold");
    const held = await holdHarness.service.sendTransfer(
      { userId: SENDER },
      {
        recipientIdentifier: `@recipient${RUN}`,
        amountMinor: 1000,
        currency: "USD",
        idempotencyKey: `test-transfers-hold-${RUN}`,
      },
    );
    expect(held.status).toBe("held");
    expect(held.holdId).toBeTruthy();
    const heldBalance = await holdHarness.ledger.getBalance(holdHarness.senderUsd);
    expect(heldBalance.heldMinor).toBeGreaterThanOrEqual(1000);

    const challengeHarness = await setup("challenge-unless-stepup");
    const challenged = await challengeHarness.service.sendTransfer(
      { userId: SENDER },
      {
        recipientIdentifier: `@recipient${RUN}`,
        amountMinor: 700,
        currency: "USD",
        idempotencyKey: `test-transfers-challenge-${RUN}`,
      },
    );
    expect(challenged.challengeRequired).toBe(true);
    expect(challenged.status).toBe("pending");
    const resumed = await challengeHarness.service.sendTransfer(
      { userId: SENDER },
      {
        recipientIdentifier: `@recipient${RUN}`,
        amountMinor: 700,
        currency: "USD",
        idempotencyKey: `test-transfers-challenge-${RUN}`,
        stepUpCompleted: true,
      },
    );
    expect(resumed.status).toBe("completed");
    expect(resumed.challengeRequired).toBeFalsy();
  });

  it("escrow hold completes on recipient confirmation and blocks double-pay of requests", async () => {
    if (!dbModule) return;
    const h = await setup("allow");
    const escrow = await h.service.sendTransfer(
      { userId: SENDER },
      {
        recipientIdentifier: `@recipient${RUN}`,
        amountMinor: 1500,
        currency: "USD",
        idempotencyKey: `test-transfers-escrow-${RUN}`,
        escrowHold: true,
      },
    );
    expect(escrow.status).toBe("held");
    const recipientBefore = (await h.ledger.getBalance(h.recipientUsd)).balanceMinor;
    const confirmed = await h.service.confirmTransfer({ userId: RECIPIENT }, escrow.id);
    expect(confirmed.status).toBe("completed");
    expect((await h.ledger.getBalance(h.recipientUsd)).balanceMinor).toBe(recipientBefore + 1500);

    const request = await h.service.createPaymentRequest(
      { userId: RECIPIENT },
      {
        payerIdentifier: `@sender${RUN}`,
        amountMinor: 2000,
        currency: "USD",
        note: "Dinner",
        idempotencyKey: `test-transfers-req-${RUN}`,
      },
    );
    const paid = await h.service.payPaymentRequest(
      { userId: SENDER },
      { requestId: request.id, idempotencyKey: `test-transfers-pay-${RUN}` },
    );
    expect(paid.request.status).toBe("paid");
    await expect(
      h.service.payPaymentRequest(
        { userId: SENDER },
        { requestId: request.id, idempotencyKey: `test-transfers-pay2-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "TRANSFER_REQUEST_ALREADY_PAID" });

    const expired = await h.service.createPaymentRequest(
      { userId: RECIPIENT },
      {
        payerIdentifier: `@sender${RUN}`,
        amountMinor: 300,
        currency: "USD",
        expiresAt: new Date(Date.now() - 1000),
        idempotencyKey: `test-transfers-expired-${RUN}`,
      },
    );
    await expect(
      h.service.payPaymentRequest(
        { userId: SENDER },
        { requestId: expired.id, idempotencyKey: `test-transfers-expay-${RUN}` },
      ),
    ).rejects.toMatchObject({ code: "TRANSFER_REQUEST_EXPIRED" });
    const viewed = await h.service.getPaymentRequest({ userId: SENDER }, expired.id);
    expect(viewed.status).toBe("expired");
  });

  it("applies the FX fee and converted credit on a cross-currency send", async () => {
    if (!dbModule) return;
    const h = await setup("allow");
    const eurBefore = (await h.ledger.getBalance(h.recipientEur)).balanceMinor;
    const feeBefore = (await h.ledger.getBalance(h.feeUsd)).balanceMinor;
    const sent = await h.service.sendTransfer(
      { userId: SENDER },
      {
        recipientIdentifier: `@recipient${RUN}`,
        amountMinor: 10_000,
        currency: "USD",
        recipientCurrency: "EUR",
        idempotencyKey: `test-transfers-fx-${RUN}`,
      },
    );
    expect(sent.status).toBe("completed");
    expect(sent.feeMinor).toBe(100);
    expect((await h.ledger.getBalance(h.recipientEur)).balanceMinor).toBe(eurBefore + 9108);
    expect((await h.ledger.getBalance(h.feeUsd)).balanceMinor).toBe(feeBefore + 100);
  });
});
