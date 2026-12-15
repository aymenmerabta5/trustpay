import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { RETENTION_POLICY } from "../src/risk/privacy/retention";
import { createRetentionService } from "../src/safety/retention-service";
import {
  ageInDays,
  isLegalHoldActive,
  isSubjectHeld,
  planRetention,
  type LegalHold,
} from "../src/safety/retention";

const NOW = new Date("2026-06-01T00:00:00Z");

function hold(overrides: Partial<LegalHold> = {}): LegalHold {
  return {
    id: "hold-1",
    subjectUserId: "user-1",
    reason: "litigation",
    reference: "CASE-42",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    expiresAt: null,
    ...overrides,
  };
}

describe("planRetention", () => {
  it("keeps a record exactly at the window and anonymises one day later", () => {
    const limit = RETENTION_POLICY.device.retentionDays;
    const decisions = planRetention([
      { id: "at-limit", category: "device", ageDays: limit },
      { id: "over-limit", category: "device", ageDays: limit + 1 },
      { id: "fresh", category: "device", ageDays: 10 },
    ]);
    expect(decisions.find((decision) => decision.id === "at-limit")?.action).toBe("keep");
    expect(decisions.find((decision) => decision.id === "over-limit")?.action).toBe("anonymise");
    expect(decisions.find((decision) => decision.id === "over-limit")?.reason).toBe("expired");
    expect(decisions.find((decision) => decision.id === "fresh")?.reason).toBe("within_retention");
  });

  it("lets a legal hold override an expired window", () => {
    const [decision] = planRetention([
      { id: "held", category: "device", ageDays: 10_000, legalHold: true },
    ]);
    expect(decision?.action).toBe("keep");
    expect(decision?.reason).toBe("legal_hold");
  });

  it("never treats an invalid age as fresh or deletable", () => {
    for (const ageDays of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const [decision] = planRetention([{ id: "bad", category: "audit", ageDays }]);
      expect(decision?.action).toBe("keep");
      expect(decision?.reason).toBe("invalid_age");
    }
  });
});

describe("legal holds", () => {
  it("is active until it expires, and exactly at expiry it is not", () => {
    expect(isLegalHoldActive(hold(), NOW)).toBe(true);
    expect(isLegalHoldActive(hold({ expiresAt: new Date("2026-06-02T00:00:00Z") }), NOW)).toBe(
      true,
    );
    expect(isLegalHoldActive(hold({ expiresAt: NOW }), NOW)).toBe(false);
    expect(isLegalHoldActive(hold({ expiresAt: new Date("2026-05-31T00:00:00Z") }), NOW)).toBe(
      false,
    );
  });

  it("matches holds by subject and ignores empty subjects", () => {
    const holds = [hold(), hold({ id: "hold-2", subjectUserId: "user-2", expiresAt: NOW })];
    expect(isSubjectHeld(holds, "user-1", NOW)).toBe(true);
    expect(isSubjectHeld(holds, "user-2", NOW)).toBe(false);
    expect(isSubjectHeld(holds, null, NOW)).toBe(false);
  });

  it("computes age in days from the record timestamp", () => {
    expect(ageInDays(new Date("2026-05-31T00:00:00Z"), NOW)).toBe(1);
    expect(ageInDays(NOW, NOW)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// DB-gated: the sweep must scan the non-device categories and honour a hold.
// ---------------------------------------------------------------------------

type DbModule = typeof import("@repo/database");
let dbModule: DbModule | null = null;
const subjectId = `retention-test-${Date.now()}`;

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
    await dbModule.db.execute(
      sql`insert into users (id, name, email) values (${subjectId}, ${subjectId}, ${`${subjectId}@example.test`}) on conflict (id) do nothing`,
    );
    // One expired audit row and one legal hold, both six years old.
    await dbModule.db.execute(sql`
      insert into audit_logs (actor_user_id, action, entity_type, entity_id, meta, created_at)
      values (${subjectId}, 'test.retention_expired', 'user', ${subjectId}, '{}'::jsonb, now() - interval '6 years')
    `);
    await dbModule.db.execute(sql`
      insert into audit_logs (actor_user_id, action, entity_type, entity_id, meta, created_at)
      values (${subjectId}, 'privacy.legal_hold_created', 'data_subject', ${subjectId},
              ${JSON.stringify({ holdId: `hold-${subjectId}`, subjectUserId: subjectId, reason: "test" })}::jsonb,
              now() - interval '6 years')
    `);
  } catch (error) {
    // CI provides Postgres; a connection failure must fail, not self-skip.
    if (process.env.CI === "true") throw error;
    dbModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { sql } = await import("drizzle-orm");
  await dbModule.db.execute(sql`delete from audit_logs where entity_id = ${subjectId}`);
  await dbModule.db.execute(sql`delete from users where id = ${subjectId}`);
});

describe("retention sweep DB integration", () => {
  it("scans audit/session/decision/payment categories and keeps held records", async () => {
    if (!dbModule) return; // self-skip
    const service = createRetentionService({ database: dbModule.db });
    const dryRun = await service.sweep({ dryRun: true });
    expect(dryRun.dryRun).toBe(true);
    expect(dryRun.categories.audit).toBeDefined();
    expect(dryRun.categories.session).toBeDefined();
    expect(dryRun.categories.decision).toBeDefined();
    expect(dryRun.categories.payment).toBeDefined();
    // The expired row is covered by the still-active hold.
    expect(dryRun.categories.audit!.held).toBeGreaterThanOrEqual(1);
    // Dry-run must not have touched the row.
    const { sql } = await import("drizzle-orm");
    const kept = await dbModule.db.execute(
      sql`select actor_user_id from audit_logs where entity_id = ${subjectId} and action = 'test.retention_expired'`,
    );
    expect((kept.rows as { actor_user_id: string | null }[])[0]?.actor_user_id).toBe(subjectId);
  });
});
