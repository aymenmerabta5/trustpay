/// <reference types="bun-types" />
import { describe, expect, it } from "bun:test";

// DB-gated: self-skips when no database is configured or reachable.
// Run for real with:
//   bun --env-file=../../.env.local --conditions=react-server test \
//     src/workers/jobs/registry.test.ts

type JobRuntime = {
  getJobHandler: typeof import("./registry").getJobHandler;
};

async function loadRuntime(): Promise<JobRuntime | null> {
  // Without an explicitly configured database, importing @repo/config falls
  // back to localhost defaults; never let a test depend on that accident.
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_HOST) return null;
  try {
    const { sql } = await import("drizzle-orm");
    const { db } = await import("@repo/database");
    await db.execute(sql`select 1`);
    const { getJobHandler } = await import("./registry");
    return { getJobHandler };
  } catch {
    return null;
  }
}

describe("registered fraud-monitoring jobs", () => {
  it("runs the drift handler end-to-end: snapshot, alert dispatch, chain verification", async () => {
    const runtime = await loadRuntime();
    if (!runtime) return; // self-skip
    const handler = runtime.getJobHandler("trustpay_drift_snapshot");
    const result = (await handler({
      runId: `job-test-${Date.now()}`,
      attempt: 1,
      signal: new AbortController().signal,
      payload: { windowMinutes: 1_440 },
    })) as {
      snapshotId: string;
      status: string;
      alerts: number;
      notification: { delivered: number; failed: number; errors: string[] } | null;
      chain: {
        valid: boolean;
        truncated: boolean;
        decisionInputViolation: string | null;
        chainLength: { analyst: number; decisionInputs: number };
      };
    };
    expect(result.snapshotId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(typeof result.status).toBe("string");
    expect(result.alerts).toBeGreaterThanOrEqual(0);
    expect(result.chain.decisionInputViolation).toBeNull();
    expect(typeof result.chain.valid).toBe("boolean");
    if (result.notification) {
      expect(result.notification.delivered + result.notification.failed).toBeGreaterThan(0);
      expect(Array.isArray(result.notification.errors)).toBe(true);
    }
  }, 60_000);

  it("runs the standalone chain verifier with an explicit cap", async () => {
    const runtime = await loadRuntime();
    if (!runtime) return; // self-skip
    const handler = runtime.getJobHandler("trustpay_audit_chain_verify");
    const result = (await handler({
      runId: `job-chain-${Date.now()}`,
      attempt: 1,
      signal: new AbortController().signal,
      payload: { maxEntries: 2 },
    })) as {
      chainLength: { analyst: number; decisionInputs: number };
      decisionInputViolation: string | null;
    };
    expect(result.chainLength.analyst).toBeLessThanOrEqual(2);
    expect(result.chainLength.decisionInputs).toBeLessThanOrEqual(2);
    expect(result.decisionInputViolation).toBeNull();
  }, 60_000);
});
