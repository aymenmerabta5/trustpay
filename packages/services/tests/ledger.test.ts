import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { computeWalletDeltas, validateBalancedEntries } from "../src/ledger/pure";

// Pure invariants run everywhere: `bun test packages/services/tests/ledger.test.ts`.
// The DB-gated suite below loads `@repo/database` + the service lazily
// (they validate env / `server-only` at import) and self-skips when no
// local database is configured. To run it for real, configure
// `.env.local`, migrate, then:
//   bun --conditions=react-server test packages/services/tests/ledger.test.ts

const aliceEntries = [
  { walletId: "w-alice", amountMinor: -5000, currency: "USD" },
  { walletId: "w-bob", amountMinor: 4850, currency: "USD" },
  { walletId: "w-fees", amountMinor: 150, currency: "USD" },
];

describe("ledger pure invariants", () => {
  it("accepts entries that sum to zero and computes per-wallet deltas", () => {
    expect(validateBalancedEntries(aliceEntries)).toHaveLength(3);
    const deltas = computeWalletDeltas(aliceEntries);
    expect(deltas.get("w-alice")).toBe(-5000);
    expect([...deltas.values()].reduce((a, b) => a + b, 0)).toBe(0);
  });

  it("rejects unbalanced, single-entry, zero-amount and cross-currency postings", () => {
    expect(() =>
      validateBalancedEntries([
        aliceEntries[0]!,
        { walletId: "x", amountMinor: 1, currency: "USD" },
      ]),
    ).toThrow();
    expect(() => validateBalancedEntries([aliceEntries[0]!])).toThrow();
    expect(() =>
      validateBalancedEntries([
        { walletId: "a", amountMinor: 0, currency: "USD" },
        { walletId: "b", amountMinor: 0, currency: "USD" },
      ]),
    ).toThrow();
    expect(() =>
      validateBalancedEntries([
        { walletId: "a", amountMinor: -100, currency: "USD" },
        { walletId: "b", amountMinor: 100, currency: "EUR" },
      ]),
    ).toThrow();
  });
});

type DbModule = typeof import("@repo/database");
type LedgerModule = typeof import("../src/ledger/service");

let dbModule: DbModule | null = null;
let ledgerModule: LedgerModule | null = null;
const createdWalletIds: string[] = [];

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    ledgerModule = (await import("../src/ledger/service")) as LedgerModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    ledgerModule = null;
  }
});

afterAll(async () => {
  if (!dbModule || createdWalletIds.length === 0) return;
  const { sql } = await import("drizzle-orm");
  const { ledgerTransactions, wallets } = dbModule;
  // ledger_entries.wallet_id is RESTRICT (ledger immutability), so test
  // transactions must be removed first; entries cascade from transactions.
  await dbModule.db
    .delete(ledgerTransactions)
    .where(sql`${ledgerTransactions.idempotencyKey} like 'test-%'`);
  await dbModule.db.delete(wallets).where(
    sql`${wallets.id} in (${sql.join(
      createdWalletIds.map((id) => sql`${id}`),
      sql`, `,
    )})`,
  );
});

async function makeWallet(label: string): Promise<string> {
  const { wallets } = dbModule!;
  const [row] = await dbModule!.db
    .insert(wallets)
    .values({
      ownerUserId: null,
      kind: "system",
      label,
      currency: "USD",
      balanceMinor: 0,
      heldMinor: 0,
      status: "active",
    })
    .returning({ id: wallets.id });
  createdWalletIds.push(row!.id);
  return row!.id;
}

describe("ledger DB invariants (local dev database)", () => {
  it("posts atomically, replays idempotently, and holds/releases safely", async () => {
    if (!dbModule || !ledgerModule) return; // self-skip: no local database configured
    const ledger = ledgerModule.createLedgerService();
    const aliceWalletId = await makeWallet("test alice");
    const bobWalletId = await makeWallet("test bob");
    const clearingWalletId = await makeWallet("test clearing");

    const posted = await ledger.postTransaction({
      kind: "topup",
      currency: "USD",
      idempotencyKey: `test-topup-${Date.now()}`,
      entries: [
        { walletId: clearingWalletId, amountMinor: -10000, currency: "USD" },
        { walletId: aliceWalletId, amountMinor: 10000, currency: "USD" },
      ],
    });
    expect(posted.replayed).toBe(false);
    expect(posted.entries.reduce((sum, entry) => sum + entry.amountMinor, 0)).toBe(0);
    expect((await ledger.getBalance(aliceWalletId)).balanceMinor).toBe(10000);

    const replay = await ledger.postTransaction({
      kind: "topup",
      currency: "USD",
      idempotencyKey: posted.idempotencyKey,
      entries: [
        { walletId: clearingWalletId, amountMinor: -10000, currency: "USD" },
        { walletId: aliceWalletId, amountMinor: 10000, currency: "USD" },
      ],
    });
    expect(replay.id).toBe(posted.id);
    expect(replay.replayed).toBe(true);
    expect((await ledger.getBalance(aliceWalletId)).balanceMinor).toBe(10000);

    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        ledger.postTransaction({
          kind: "transfer",
          currency: "USD",
          idempotencyKey: `test-transfer-${Date.now()}-${i}`,
          entries: [
            { walletId: aliceWalletId, amountMinor: -100, currency: "USD" },
            { walletId: bobWalletId, amountMinor: 100, currency: "USD" },
          ],
        }),
      ),
    );
    expect((await ledger.getBalance(bobWalletId)).balanceMinor).toBe(500);

    const hold = await ledger.createHold({
      walletId: aliceWalletId,
      amountMinor: 1000,
      currency: "USD",
      reason: "test hold",
    });
    expect((await ledger.getBalance(aliceWalletId)).availableMinor).toBe(8500);
    await ledger.releaseHold(hold.id);
    expect((await ledger.getBalance(aliceWalletId)).availableMinor).toBe(9500);

    const result = await ledger.reconcile("USD");
    expect(result.balanced).toBe(true);
  });
});
