import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { apiKeys, jobDefinitions, webhookDeliveries, webhookEndpoints } from "../schema/index";
import type { SeedContext } from "./index";

/**
 * A11 demo seed (idempotent): a demo API key + webhook endpoint for alice,
 * a sample delivered webhook, and the webhook-delivery job definition the
 * integrator's worker must register (see services/developer/jobs.ts).
 * The demo key secret is a fixed simulation credential for local demo use
 * only: `tp_test_demo_alice_secret_0001` (SHA-256 hashed at rest, like all
 * keys). The demo webhook secret is stored in the legacy plain form the
 * developer service accepts for seed data.
 */
export const DEMO_ALICE_API_KEY_SECRET = "tp_test_demo_alice_secret_0001";
export const DEMO_ALICE_WEBHOOK_SECRET = "whsec_demo_alice_secret_0001";
export const DEMO_WEBHOOK_URL = "http://localhost:4319/trustpay-webhook";

export async function seedDeveloper(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const aliceId = "trustpay_alice";
  const now = ctx.now();

  const [existingJob] = await db
    .select({ id: jobDefinitions.id })
    .from(jobDefinitions)
    .where(eq(jobDefinitions.type, "trustpay.webhook_delivery"))
    .limit(1);
  if (!existingJob) {
    await db.insert(jobDefinitions).values({
      id: "trustpay_webhook_delivery",
      type: "trustpay.webhook_delivery",
      enabled: true,
      defaultMaxAttempts: 5,
    });
  }

  const keyHash = createHash("sha256").update(DEMO_ALICE_API_KEY_SECRET, "utf8").digest("hex");
  const [existingKey] = await db
    .select({ id: apiKeys.id })
    .from(apiKeys)
    .where(and(eq(apiKeys.userId, aliceId), eq(apiKeys.keyHash, keyHash)))
    .limit(1);
  if (!existingKey) {
    await db.insert(apiKeys).values({
      userId: aliceId,
      name: "Alice demo key",
      keyPrefix: DEMO_ALICE_API_KEY_SECRET.slice(0, 20),
      keyHash,
      scopes: ["read", "payments", "webhooks"],
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
  }

  let endpointId: string | null = null;
  const [existingEndpoint] = await db
    .select({ id: webhookEndpoints.id })
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.userId, aliceId), eq(webhookEndpoints.url, DEMO_WEBHOOK_URL)))
    .limit(1);
  if (existingEndpoint) {
    endpointId = existingEndpoint.id;
  } else {
    const [inserted] = await db
      .insert(webhookEndpoints)
      .values({
        userId: aliceId,
        url: DEMO_WEBHOOK_URL,
        description: "Local demo receiver (see A11 handoff test endpoint)",
        secretEncrypted: DEMO_ALICE_WEBHOOK_SECRET,
        events: ["payment.completed", "payment.sent", "refund.created", "payout.completed"],
        status: "active",
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: webhookEndpoints.id });
    endpointId = inserted!.id;
  }

  if (endpointId) {
    const idempotencyKey = `evt:seed-demo-payment-completed:${endpointId}`;
    const [existingDelivery] = await db
      .select({ id: webhookDeliveries.id })
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.idempotencyKey, idempotencyKey))
      .limit(1);
    if (!existingDelivery) {
      await db.insert(webhookDeliveries).values({
        endpointId,
        eventType: "payment.completed",
        payload: {
          id: "seed-demo-payment-completed",
          type: "payment.completed",
          created_at: now.toISOString(),
          data: { user_id: aliceId, amount_minor: 5000, currency: "USD", demo: true },
        },
        status: "delivered",
        attempts: 1,
        responseCode: 200,
        idempotencyKey,
        deliveredAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }
  }
}
