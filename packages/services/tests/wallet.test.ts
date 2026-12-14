import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { eq, sql } from "drizzle-orm";

// DB-gated like ledger.test.ts: run with
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/wallet.test.ts
// (plus dummy UPSTASH_* env vars). Self-skips when no local DB is configured.
// Creates throwaway users/wallets and cleans them up afterwards.

type DbModule = typeof import("@repo/database");
type WalletModule = typeof import("../src/wallet/index");
type LedgerModule = typeof import("../src/ledger/index");

let dbModule: DbModule | null = null;
let walletModule: WalletModule | null = null;
let ledgerModule: LedgerModule | null = null;

const RUN = `wtest-${Date.now()}`;
const aliceId = `trustpay_${RUN}_alice`;
const bobId = `trustpay_${RUN}_bob`;
let clearingWalletId = ""; // seeded clearing USD wallet (earliest) used by the service
let aliceWalletId = "";

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    walletModule = (await import("../src/wallet/index")) as WalletModule;
    ledgerModule = (await import("../src/ledger/index")) as LedgerModule;
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    walletModule = null;
    ledgerModule = null;
    return;
  }
  const { users, wallets } = dbModule;
  for (const [id, email] of [
    [aliceId, `${RUN}-alice@trustpay.test`],
    [bobId, `${RUN}-bob@trustpay.test`],
  ] as const) {
    await dbModule.db
      .insert(users)
      .values({ id, name: `Wallet Test ${id}`, email, emailVerified: true, role: "user" })
      .onConflictDoNothing();
  }
  const [aliceWallet] = await dbModule.db
    .insert(wallets)
    .values({
      ownerUserId: aliceId,
      kind: "user",
      label: `${RUN} alice USD`,
      currency: "USD",
      balanceMinor: 0,
      heldMinor: 0,
      status: "active",
    })
    .returning({ id: wallets.id });
  aliceWalletId = aliceWallet!.id;
  const [bobWallet] = await dbModule.db
    .insert(wallets)
    .values({
      ownerUserId: bobId,
      kind: "user",
      label: `${RUN} bob USD`,
      currency: "USD",
      balanceMinor: 0,
      heldMinor: 0,
      status: "active",
    })
    .returning({ id: wallets.id });
  void bobWallet;
  // The wallet service resolves the earliest system clearing wallet per
  // currency, which on the shared dev DB is the base-seeded one. Capture
  // it so cleanup can relatively restore its balance after deleting our
  // test ledger transactions (deleting entries does not move balances).
  const clearingRows = await dbModule.db
    .select({ id: wallets.id })
    .from(wallets)
    .where(
      sql`${wallets.kind} = 'system' and ${wallets.systemKind} = 'clearing' and ${wallets.currency} = 'USD'`,
    )
    .orderBy(sql`${wallets.createdAt} asc`)
    .limit(1);
  clearingWalletId = clearingRows[0]!.id;
});

afterAll(async () => {
  if (!dbModule) return;
  const { ledgerEntries, ledgerTransactions, walletTopups, walletWithdrawals, wallets, users } =
    dbModule;
  // Net delta this run applied to the shared seeded clearing wallet, so its
  // balance can be restored relatively (never clobbering other agents' work).
  const deltaRows = await dbModule.db.execute(sql`
    select coalesce(sum(e.amount_minor), 0)::int as delta
    from ledger_entries e
    join ledger_transactions t on t.id = e.transaction_id
    where e.wallet_id = ${clearingWalletId} and t.actor_user_id in (${aliceId}, ${bobId})
  `);
  const delta = Number((deltaRows.rows[0] as { delta: number }).delta);
  await dbModule.db
    .delete(walletTopups)
    .where(sql`${walletTopups.idempotencyKey} like ${`wt-%-${RUN}`}`);
  await dbModule.db
    .delete(walletWithdrawals)
    .where(sql`${walletWithdrawals.idempotencyKey} like ${`wt-%-${RUN}`}`);
  await dbModule.db
    .delete(ledgerTransactions)
    .where(sql`${ledgerTransactions.actorUserId} in (${aliceId}, ${bobId})`);
  if (delta !== 0) {
    await dbModule.db
      .update(wallets)
      .set({ balanceMinor: sql`${wallets.balanceMinor} - ${delta}` })
      .where(eq(wallets.id, clearingWalletId));
  }
  void ledgerEntries;
  await dbModule.db.delete(wallets).where(sql`${wallets.ownerUserId} in (${aliceId}, ${bobId})`);
  await dbModule.db.delete(users).where(sql`${users.id} in (${aliceId}, ${bobId})`);
});

function makeService(riskDecision?: "allow" | "block") {
  const ledger = ledgerModule!.createLedgerService();
  return {
    ledger,
    wallet: walletModule!.createWalletService({
      ledger: ledger as never,
      risk: {
        async evaluate() {
          return riskDecision === "block"
            ? { decision: "block" as const, score: 99, ruleHits: [] }
            : { decision: "allow" as const, score: 0, ruleHits: [] };
        },
      },
      audit: ledger,
    }),
  };
}

const alice = () => ({ userId: aliceId });
const bob = () => ({ userId: bobId });

describe("wallet service (local dev database)", () => {
  it("tops up from a simulated bank account and summary matches the ledger", async () => {
    if (!dbModule) return;
    const { wallet, ledger } = makeService();
    const bank = await wallet.addBankAccount(alice(), {
      label: "Test Bank",
      accountNumberMasked: "DE89 •••• 4821",
      currency: "USD",
      isDefault: true,
    });
    const topup = await wallet.createTopup(alice(), {
      amountMinor: 50000,
      currency: "USD",
      bankAccountId: bank.id,
      idempotencyKey: `wt-topup-${RUN}`,
    });
    expect(topup.status).toBe("completed");
    expect(topup.ledgerTransactionId).toBeTruthy();

    const balance = await ledger.getBalance(aliceWalletId);
    expect(balance.balanceMinor).toBe(50000);
    expect(balance.availableMinor).toBe(50000);

    const summary = await wallet.getSummary(alice());
    const usd = summary.wallets.find((w) => w.currency === "USD");
    expect(usd?.availableMinor).toBe(balance.availableMinor);
    expect(usd?.balanceMinor).toBe(balance.balanceMinor);
  });

  it("replays the same idempotency key without double-posting", async () => {
    if (!dbModule) return;
    const { wallet } = makeService();
    const first = await wallet.createTopup(alice(), {
      amountMinor: 50000,
      currency: "USD",
      idempotencyKey: `wt-topup-${RUN}`,
    });
    const replay = await wallet.createTopup(alice(), {
      amountMinor: 50000,
      currency: "USD",
      idempotencyKey: `wt-topup-${RUN}`,
    });
    expect(replay.id).toBe(first.id);
    const summary = await wallet.getSummary(alice());
    expect(summary.wallets.find((w) => w.currency === "USD")?.balanceMinor).toBe(50000);
  });

  it("handles concurrent top-ups with distinct keys", async () => {
    if (!dbModule) return;
    const { wallet } = makeService();
    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        wallet.createTopup(alice(), {
          amountMinor: 1000,
          currency: "USD",
          idempotencyKey: `wt-concurrent-${i}-${RUN}`,
        }),
      ),
    );
    const summary = await wallet.getSummary(alice());
    expect(summary.wallets.find((w) => w.currency === "USD")?.balanceMinor).toBe(55000);
  });

  it("rejects withdrawals beyond available balance with a typed error", async () => {
    if (!dbModule) return;
    const { wallet } = makeService();
    let caught: unknown = null;
    try {
      await wallet.createWithdrawal(alice(), {
        amountMinor: 999999,
        currency: "USD",
        idempotencyKey: `wt-bigdraw-${RUN}`,
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(walletModule!.WalletError);
    expect((caught as { code: string }).code).toBe("WALLET_INSUFFICIENT_FUNDS");
    const summary = await wallet.getSummary(alice());
    expect(summary.wallets.find((w) => w.currency === "USD")?.balanceMinor).toBe(55000);
  });

  it("withdraws to the simulated bank (clearing credited, wallet debited)", async () => {
    if (!dbModule) return;
    const { wallet, ledger } = makeService();
    const clearingBefore = (await ledger.getBalance(clearingWalletId)).balanceMinor;
    const withdrawal = await wallet.createWithdrawal(alice(), {
      amountMinor: 5000,
      currency: "USD",
      idempotencyKey: `wt-draw-${RUN}`,
    });
    expect(withdrawal.status).toBe("completed");
    expect(withdrawal.netMinor).toBe(5000);
    expect((await ledger.getBalance(aliceWalletId)).balanceMinor).toBe(50000);
    expect((await ledger.getBalance(clearingWalletId)).balanceMinor).toBe(clearingBefore + 5000);
  });

  it("shows holds in summary/list and restores availability on release", async () => {
    if (!dbModule) return;
    const { wallet, ledger } = makeService();
    const hold = await ledger.createHold({
      walletId: aliceWalletId,
      amountMinor: 10000,
      currency: "USD",
      reason: "test hold",
      idempotencyKey: `wt-hold-${RUN}`,
    });
    const summary = await wallet.getSummary(alice());
    const usd = summary.wallets.find((w) => w.currency === "USD");
    expect(usd?.heldMinor).toBe(10000);
    expect(usd?.availableMinor).toBe(40000);
    expect(summary.totalHeldMinorByCurrency).toContainEqual({
      currency: "USD",
      heldMinor: 10000,
    });
    const holds = await wallet.listHolds(alice());
    expect(holds.items.some((h) => h.id === hold.id)).toBe(true);

    await ledger.releaseHold(hold.id, aliceId);
    const after = await wallet.getSummary(alice());
    expect(after.wallets.find((w) => w.currency === "USD")?.availableMinor).toBe(50000);
  });

  it("isolates history and transaction detail by owner", async () => {
    if (!dbModule) return;
    const { wallet } = makeService();
    const aliceHistory = await wallet.listHistory(alice(), { limit: 50 });
    expect(aliceHistory.items.length).toBeGreaterThan(0);
    expect(
      aliceHistory.items.every(
        (item) => item.transactionKind === "topup" || item.transactionKind === "withdrawal",
      ),
    ).toBe(true);

    const bobHistory = await wallet.listHistory(bob(), { limit: 50 });
    expect(bobHistory.items).toHaveLength(0);

    const topupEntry = aliceHistory.items.find((item) => item.amountMinor === 50000);
    expect(topupEntry).toBeTruthy();
    const txId = topupEntry!.transactionId;
    const detail = await wallet.getTransaction(alice(), { transactionId: txId });
    expect(detail.entries.some((entry) => entry.amountMinor === 50000)).toBe(true);
    expect(detail.ownAmountMinor).toBe(50000);

    let caught: unknown = null;
    try {
      await wallet.getTransaction(bob(), { transactionId: txId });
    } catch (error) {
      caught = error;
    }
    expect((caught as { code?: string } | null)?.code).toBe("WALLET_TRANSACTION_NOT_FOUND");

    const filtered = await wallet.listHistory(alice(), { kind: "withdrawal" });
    expect(filtered.items.every((item) => item.transactionKind === "withdrawal")).toBe(true);
    const dated = await wallet.listHistory(alice(), {
      from: new Date(Date.now() - 60_000).toISOString(),
      to: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(dated.items.length).toBeGreaterThan(0);
  });

  it("blocks money movement when risk decides block, posting nothing", async () => {
    if (!dbModule) return;
    const { wallet } = makeService("block");
    let caught: unknown = null;
    try {
      await wallet.createTopup(alice(), {
        amountMinor: 100,
        currency: "USD",
        idempotencyKey: `wt-risk-${RUN}`,
      });
    } catch (error) {
      caught = error;
    }
    expect((caught as { code?: string } | null)?.code).toBe("WALLET_RISK_BLOCKED");
    const summary = await wallet.getSummary(alice());
    expect(summary.wallets.find((w) => w.currency === "USD")?.balanceMinor).toBe(50000);
  });

  it("keeps bank accounts owner-scoped (add/list/remove, default promotion)", async () => {
    if (!dbModule) return;
    const { wallet } = makeService();
    const mine = await wallet.listBankAccounts(alice());
    expect(mine.items.length).toBeGreaterThan(0);
    expect(mine.items.some((account) => account.isDefault)).toBe(true);

    const bobAccounts = await wallet.listBankAccounts(bob());
    expect(bobAccounts.items).toHaveLength(0);

    const foreignId = mine.items[0]!.id;
    let caught: unknown = null;
    try {
      await wallet.removeBankAccount(bob(), { bankAccountId: foreignId });
    } catch (error) {
      caught = error;
    }
    expect((caught as { code?: string } | null)?.code).toBe("WALLET_BANK_ACCOUNT_NOT_FOUND");

    const extra = await wallet.addBankAccount(alice(), {
      label: "Second Bank",
      accountNumberMasked: "DE89 •••• 9999",
      currency: "USD",
      isDefault: true,
    });
    const afterAdd = await wallet.listBankAccounts(alice());
    expect(afterAdd.items.find((a) => a.id === extra.id)?.isDefault).toBe(true);
    expect(afterAdd.items.filter((a) => a.isDefault)).toHaveLength(1);

    await wallet.removeBankAccount(alice(), { bankAccountId: extra.id });
    const afterRemove = await wallet.listBankAccounts(alice());
    expect(afterRemove.items.some((a) => a.id === extra.id)).toBe(false);
    expect(afterRemove.items.some((a) => a.isDefault)).toBe(true);
  });

  it("reconciles USD after all operations", async () => {
    if (!dbModule) return;
    const { ledger } = makeService();
    const result = await ledger.reconcile("USD");
    // Other agents share this dev DB; only assert our wallets are consistent.
    const ours = result.discrepancies.filter((d) => d.walletId === aliceWalletId);
    expect(ours).toHaveLength(0);
  });
});
