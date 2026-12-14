import { eq } from "drizzle-orm";
import { riskRules } from "../schema/index";
import type { SeedContext } from "./index";

/**
 * A08 default risk rules (idempotent: existing codes are left untouched so
 * admin edits survive re-seeding). Numbers align with docs/trustpay/ATTACKS.md
 * and the A08 brief; kept in sync with DEFAULT_RISK_RULES in
 * packages/services/src/risk/pure.ts.
 *
 * - structuring: 5 payments of $900.00-$999.99 (just under the $1,000.00
 *   threshold) within 60 minutes -> hold (ATTACKS #4: 8 x $990)
 * - velocity: 10th payment within 10 minutes -> hold (ATTACKS #5)
 * - new recipient: first payment >= $500.00 to a non-contact -> hold (#3)
 * - amount threshold: >= $2,000.00 -> step-up challenge (ATTACKS #2)
 * - device mismatch -> challenge (#2), blacklist -> block (#3)
 * - refund velocity: 5th refund in 60 minutes -> hold (#6)
 * - login anomaly: 10 failed logins in 60 minutes -> block (#9)
 */
const DEFAULT_RULES = [
  {
    code: "blacklist_global",
    name: "Blacklist",
    description: "Blocked users, emails, devices and IPs (seeded with the attacker persona).",
    scope: "*",
    condition: {
      type: "blacklist",
      entries: [
        { kind: "user", value: "trustpay_attacker" },
        { kind: "email", value: "attacker@trustpay.test" },
      ],
    },
    action: "block",
    scoreContribution: 100,
    priority: 1,
  },
  {
    code: "login_anomaly_lockout",
    name: "Login anomaly lockout",
    description: "10 failed logins in 60 minutes blocks the attempt (credential stuffing).",
    scope: "login",
    condition: { type: "login_anomaly", windowMinutes: 60, maxFailedLogins: 10 },
    action: "block",
    scoreContribution: 100,
    priority: 5,
  },
  {
    code: "structuring_hold",
    name: "Structuring hold",
    description:
      "5+ payments in the $900.00-$999.99 band within 60 minutes (just under the $1,000.00 reporting threshold) are held for review.",
    scope: "payment",
    condition: {
      type: "structuring",
      thresholdMinor: 100_000,
      lowerBandMinor: 90_000,
      windowMinutes: 60,
      minCount: 5,
    },
    action: "hold",
    scoreContribution: 80,
    priority: 10,
  },
  {
    code: "velocity_hold",
    name: "Velocity hold",
    description: "The 10th payment within 10 minutes by one actor is held for review.",
    scope: "payment",
    condition: { type: "velocity", windowMinutes: 10, maxCount: 10 },
    action: "hold",
    scoreContribution: 60,
    priority: 20,
  },
  {
    code: "new_recipient_hold",
    name: "New recipient hold",
    description:
      "First payment to a counterparty who is not a contact, of $500.00 or more, is held (phishing-payout defense).",
    scope: "payment",
    condition: { type: "new_recipient", thresholdMinor: 50_000 },
    action: "hold",
    scoreContribution: 50,
    priority: 30,
  },
  {
    code: "refund_velocity_hold",
    name: "Refund velocity hold",
    description: "The 5th refund request within 60 minutes by one actor is held for review.",
    scope: "refund",
    condition: { type: "refund_velocity", windowMinutes: 60, maxCount: 5 },
    action: "hold",
    scoreContribution: 60,
    priority: 40,
  },
  {
    code: "device_mismatch_challenge",
    name: "Device mismatch challenge",
    description: "A new device/IP for the actor requires a step-up OTP challenge.",
    scope: "*",
    condition: { type: "device_mismatch" },
    action: "challenge",
    scoreContribution: 40,
    priority: 50,
  },
  {
    code: "amount_threshold_challenge",
    name: "Large amount challenge",
    description: "Payments of $2,000.00 or more require a step-up OTP challenge.",
    scope: "payment",
    condition: { type: "amount_threshold", thresholdMinor: 200_000 },
    action: "challenge",
    scoreContribution: 40,
    priority: 60,
  },
] as const;

export async function seedRisk(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  for (const rule of DEFAULT_RULES) {
    const [existing] = await db
      .select({ id: riskRules.id })
      .from(riskRules)
      .where(eq(riskRules.code, rule.code))
      .limit(1);
    if (existing) continue;
    await db.insert(riskRules).values({
      code: rule.code,
      name: rule.name,
      description: rule.description,
      scope: rule.scope,
      condition: { ...rule.condition },
      action: rule.action,
      scoreContribution: rule.scoreContribution,
      priority: rule.priority,
      createdById: "trustpay_admin",
    });
  }
}
