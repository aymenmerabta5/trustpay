// E2E fixture: one running Tier 2 run with a harness session, bound to a real
// analyst-queue subject created by the Tier 0/1 scoring path.
//
// The Eve dispatcher is a fail-closed stub in this deployment, so no run can be
// dispatched by the product itself. This fixture stands in for the harness side
// of the session: the run row is real, and every tool call afterwards goes
// through the signed internal gateway. The run never moves money and never
// stores PII.
//
// Usage (from apps/web, with the repository environment):
//   bun --env-file=../../.env.local e2e/fixtures/seed-tier2-run.ts <queueId>

import { db, pool } from "@repo/database";
import { riskAgentRuns } from "@repo/database/schema";

const queueId = process.argv[2]?.trim();
if (!queueId) throw new Error("queueId is required");

const now = new Date();
const runId = crypto.randomUUID();
const harnessSessionId = `e2e-harness-${crypto.randomUUID()}`;

await db.insert(riskAgentRuns).values({
  id: runId,
  tier: "tier2",
  trigger: "queue",
  address: `risk-case:queue:${queueId}:e2e-${now.getTime()}`,
  harnessSessionId,
  status: "running",
  subjectType: "queue",
  subjectId: queueId,
  scope: { e2e: true, queueId },
  inputHash: `e2e:${queueId}:${now.getTime()}`,
  idempotencyKey: `e2e:tier2:${runId}`,
  model: "e2e-harness",
  promptVersion: "e2e",
  policyVersion: "e2e",
  budget: {
    maxSteps: 20,
    maxTokens: 60_000,
    maxWallClockMs: 10 * 60_000,
    maxCostMinor: 100,
  },
  usage: { steps: 0, tokensIn: 0, tokensOut: 0, costMinor: 0, durationMs: 0 },
  outcome: null,
  error: null,
  createdByType: "system",
  createdById: "system:risk-agent",
  attempts: 1,
  startedAt: now,
  createdAt: now,
  updatedAt: now,
});

console.log(JSON.stringify({ runId, harnessSessionId, queueId }));
await pool.end();
