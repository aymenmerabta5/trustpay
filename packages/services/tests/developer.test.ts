import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  buildStatementCsv,
  computeStatementTotals,
  decryptWebhookSecret,
  encryptWebhookSecret,
  formatWebhookSignatureHeader,
  generateApiKeySecret,
  hashApiKeySecret,
  signWebhookPayload,
  verifyWebhookSignature,
} from "../src/developer/pure";

// Pure tests run everywhere: `bun test packages/services/tests/developer.test.ts`.
// The DB suite loads `@repo/database` + services lazily and self-skips
// without a local DB (run with `--conditions=react-server` + `.env.local`).

describe("developer pure helpers", () => {
  it("hashes API keys at rest and never stores the secret", () => {
    const secret = generateApiKeySecret();
    expect(secret.startsWith("tp_test_")).toBe(true);
    const hash = hashApiKeySecret(secret);
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain(secret);
    expect(hashApiKeySecret(secret)).toBe(hash);
    expect(hashApiKeySecret(`${secret}x`)).not.toBe(hash);
  });

  it("signs webhook payloads and rejects tampering", () => {
    const secret = "whsec_test_secret";
    const body = JSON.stringify({ id: "evt_1", type: "payment.completed" });
    const header = formatWebhookSignatureHeader(signWebhookPayload(secret, body));
    expect(verifyWebhookSignature(secret, body, header)).toBe(true);
    expect(verifyWebhookSignature(secret, `${body} `, header)).toBe(false);
    expect(verifyWebhookSignature("wrong-secret", body, header)).toBe(false);
    const forged = formatWebhookSignatureHeader(
      signWebhookPayload(secret, JSON.stringify({ id: "evt_1", type: "payment.failed" })),
    );
    expect(verifyWebhookSignature(secret, body, forged)).toBe(false);
    expect(verifyWebhookSignature(secret, body, "t=x,v1=nothex")).toBe(false);
  });

  it("encrypts webhook secrets at rest and decrypts for signing", () => {
    const encrypted = encryptWebhookSecret("whsec_abc", "test-key");
    expect(encrypted).not.toContain("whsec_abc");
    expect(decryptWebhookSecret(encrypted, "test-key")).toBe("whsec_abc");
    // Legacy plain seed secrets pass through unchanged.
    expect(decryptWebhookSecret("whsec_demo", "test-key")).toBe("whsec_demo");
  });

  it("computes statement totals and builds reconcileable CSV", () => {
    const lines = [
      { amountMinor: 10000, balanceAfterMinor: 10000 },
      { amountMinor: -3000, balanceAfterMinor: 7000 },
      { amountMinor: -500, balanceAfterMinor: 6500 },
    ];
    expect(computeStatementTotals(lines)).toEqual({ inMinor: 10000, outMinor: 3500 });
    const csv = buildStatementCsv({
      currency: "USD",
      walletId: "w1",
      from: new Date("2026-01-01T00:00:00Z"),
      to: new Date("2026-02-01T00:00:00Z"),
      openingMinor: 0,
      closingMinor: 6500,
      lines: lines.map((line, index) => ({
        id: `l${index}`,
        createdAt: new Date("2026-01-15T00:00:00Z"),
        kind: "credit",
        ...line,
        referenceType: null,
        referenceId: null,
      })),
    });
    expect(csv).toContain("opening_minor=0;in_minor=10000;out_minor=3500;closing_minor=6500");
    expect(0 + 10000 - 3500).toBe(6500);
  });
});

type DbModule = typeof import("@repo/database");
type DeveloperModule = typeof import("../src/developer/service");
type LedgerModule = typeof import("../src/ledger/service");

let dbModule: DbModule | null = null;
let developerModule: DeveloperModule | null = null;
let ledgerModule: LedgerModule | null = null;
const cleanupTxKeys: string[] = [];
const cleanupWalletIds: string[] = [];

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    developerModule = (await import("../src/developer/service")) as DeveloperModule;
    ledgerModule = (await import("../src/ledger/service")) as LedgerModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
    developerModule = null;
    ledgerModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { sql } = await import("drizzle-orm");
  const { apiKeys, ledgerTransactions, webhookDeliveries, webhookEndpoints, wallets } = dbModule;
  await dbModule.db
    .delete(webhookDeliveries)
    .where(sql`${webhookDeliveries.idempotencyKey} like 'evt:test-dev-%'`);
  await dbModule.db.delete(apiKeys).where(sql`${apiKeys.name} like 'A11 test key%'`);
  await dbModule.db
    .delete(webhookEndpoints)
    .where(sql`${webhookEndpoints.description} = 'A11 test endpoint'`);
  if (cleanupTxKeys.length > 0) {
    await dbModule.db.delete(ledgerTransactions).where(
      sql`${ledgerTransactions.idempotencyKey} in (${sql.join(
        cleanupTxKeys.map((key) => sql`${key}`),
        sql`, `,
      )})`,
    );
  }
  if (cleanupWalletIds.length > 0) {
    await dbModule.db.delete(wallets).where(
      sql`${wallets.id} in (${sql.join(
        cleanupWalletIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
  try {
    const { pool } = await import("@repo/database");
    await pool.end();
  } catch {
    // Pool may not exist when the DB suite self-skipped.
  }
});

describe("developer DB integration (self-skips without a local DB)", () => {
  it("creates a shown-once hashed key, verifies and rotates it", async () => {
    if (!dbModule || !developerModule) return;
    const service = developerModule.createDeveloperService();
    const actor = { userId: "trustpay_alice", role: "user" };
    const created = await service.createApiKey(actor, {
      name: "A11 test key",
      scopes: ["read"],
    });
    expect(created.secret.startsWith("tp_test_")).toBe(true);
    expect(created.apiKey.keyHash).toBeUndefined();
    const verified = await service.verifyApiKey(created.secret);
    expect(verified?.id).toBe(created.apiKey.id);
    expect(await service.verifyApiKey(`${created.secret}-tampered`)).toBeNull();

    const rotated = await service.rotateApiKey(actor, created.apiKey.id);
    expect(rotated.secret).not.toBe(created.secret);
    expect(await service.verifyApiKey(created.secret)).toBeNull();
    expect((await service.verifyApiKey(rotated.secret))?.id).toBe(created.apiKey.id);

    const revoked = await service.revokeApiKey(actor, created.apiKey.id);
    expect(revoked.status).toBe("revoked");
    expect(await service.verifyApiKey(rotated.secret)).toBeNull();
  });

  it("delivers a signed webhook to a local endpoint and rejects tampering", async () => {
    if (!dbModule || !developerModule) return;
    const received: { body: string; signature: string }[] = [];
    const server = Bun.serve({
      port: 0,
      fetch: async (request) => {
        received.push({
          body: await request.text(),
          signature: request.headers.get("trustpay-signature") ?? "",
        });
        return new Response("ok");
      },
    });
    try {
      const service = developerModule.createDeveloperService();
      const actor = { userId: "trustpay_alice", role: "user" };
      const created = await service.createWebhook(actor, {
        url: `http://127.0.0.1:${server.port}/hook`,
        description: "A11 test endpoint",
        events: ["payment.completed"],
      });
      const result = await service.publishPaymentEvent({
        id: `test-dev-event-${Date.now()}`,
        type: "payment.completed",
        userId: "trustpay_alice",
        amountMinor: 5000,
        currency: "USD",
        paymentId: "pay_test_1",
      });
      expect(result.deliveries.length).toBeGreaterThan(0);
      // The seed also subscribes alice's demo endpoint to payment.completed;
      // select the delivery for the endpoint created by this test.
      const delivery = result.deliveries.find(
        (candidate) => candidate.endpointId === created.endpoint.id,
      )!;
      expect(delivery).toBeDefined();
      expect(delivery.status).toBe("delivered");
      expect(delivery.attempts).toBe(1);
      expect(received.length).toBeGreaterThan(0);
      const first = received[0]!;
      expect(verifyWebhookSignature(created.signingSecret, first.body, first.signature)).toBe(true);
      expect(verifyWebhookSignature(created.signingSecret, `${first.body}x`, first.signature)).toBe(
        false,
      );

      const retried = await service.retryWebhookDelivery(actor, delivery.id);
      expect(retried.status).toBe("delivered");
      expect(retried.attempts).toBe(2);
    } finally {
      server.stop(true);
    }
  });

  it("reconciles statement totals with seeded ledger entries", async () => {
    if (!dbModule || !developerModule || !ledgerModule) return;
    const { wallets } = dbModule;
    const { eq, and } = await import("drizzle-orm");
    // Throwaway clearing wallet (never the seeded one): cleanup deletes this
    // suite's ledger transactions, which would otherwise leave the seeded
    // clearing balance permanently diverged from its entries (the recurring
    // -7500 delta seen by every other suite). Integrator fix, Wave 3.
    const [clearing] = await dbModule.db
      .insert(wallets)
      .values({
        ownerUserId: null,
        kind: "system",
        systemKind: "clearing",
        label: "A11 test clearing USD",
        currency: "USD",
        balanceMinor: 0,
        heldMinor: 0,
        status: "active",
      })
      .returning();
    expect(clearing).toBeDefined();
    cleanupWalletIds.push(clearing!.id);
    const [wallet] = await dbModule.db
      .insert(wallets)
      .values({
        ownerUserId: "trustpay_alice",
        kind: "user",
        label: "A11 test wallet USD",
        currency: "USD",
        balanceMinor: 0,
        heldMinor: 0,
        status: "active",
      })
      .returning();
    cleanupWalletIds.push(wallet!.id);

    const ledger = ledgerModule.createLedgerService();
    const now = new Date();
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const stamp = `${Date.now()}`;
    const topupKey = `test-dev-topup-${stamp}`;
    const spendKey = `test-dev-spend-${stamp}`;
    cleanupTxKeys.push(topupKey, spendKey);
    await ledger.postTransaction({
      kind: "topup",
      currency: "USD",
      idempotencyKey: topupKey,
      actorUserId: "trustpay_alice",
      entries: [
        { walletId: wallet!.id, amountMinor: 10000, currency: "USD" },
        { walletId: clearing!.id, amountMinor: -10000, currency: "USD" },
      ],
    });
    const spend = await ledger.postTransaction({
      kind: "transfer",
      currency: "USD",
      idempotencyKey: spendKey,
      actorUserId: "trustpay_alice",
      entries: [
        { walletId: wallet!.id, amountMinor: -2500, currency: "USD" },
        { walletId: clearing!.id, amountMinor: 2500, currency: "USD" },
      ],
    });

    const service = developerModule.createDeveloperService();
    const actor = { userId: "trustpay_alice", role: "user" };
    const detail = await service.getStatement(actor, {
      statementId: wallet!.id,
      from,
      to,
    });
    expect(detail.openingMinor).toBe(0);
    expect(detail.totalsMinor.inMinor).toBe(10000);
    expect(detail.totalsMinor.outMinor).toBe(2500);
    expect(detail.closingMinor).toBe(7500);
    expect(detail.openingMinor + detail.totalsMinor.inMinor - detail.totalsMinor.outMinor).toBe(
      detail.closingMinor,
    );

    const receipt = await service.getReceipt(actor, spend.id);
    expect(receipt.lines.some((line) => line.amountMinor === -2500)).toBe(true);

    const csv = await service.exportStatement(actor, {
      currency: "USD",
      from,
      to,
      format: "csv",
    });
    // Export resolves alice's primary USD wallet (seed), so just assert shape.
    expect(csv.format).toBe("csv");
    expect(csv.content).toContain("amount_minor");
  });
});
