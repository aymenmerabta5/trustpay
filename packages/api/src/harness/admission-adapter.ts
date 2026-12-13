import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gt, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@repo/database";
import {
  harnessAgentAdmissions,
  harnessAgentRuntimeEvents,
  harnessAgentRuntimeSessions,
} from "@repo/database";
import {
  HARNESS_ADMISSION_LEASE_MS,
  HARNESS_MAX_CONCURRENT_OPERATIONS,
  HARNESS_MAX_OPERATIONS_PER_WINDOW,
  HARNESS_OPERATION_RATE_WINDOW_MS,
  isTerminalHarnessRuntimeEvent,
  type AgentAdmissionPort,
  type AgentRuntimeAdmissionPort,
} from "@repo/services/harness";

// With no billing capability, the application sponsors verified users within the same durable admission limits.
const APPLICATION_SPONSORED_HARNESS_ACCESS = true;

export const agentAdmissionPort = {
  async admit(input) {
    if (!input.actor.emailVerified) {
      return { ok: false as const, code: "HARNESS_ENTITLEMENT_REQUIRED" as const };
    }
    const now = input.requestedAt;
    if (!Number.isFinite(now.getTime())) throw new Error("Harness admission timestamp is invalid");
    const rateWindowMs = HARNESS_OPERATION_RATE_WINDOW_MS;
    const operationLimit = HARNESS_MAX_OPERATIONS_PER_WINDOW;
    const windowStartedAt = new Date(now.getTime() - rateWindowMs);
    const leaseExpiresAt = new Date(now.getTime() + HARNESS_ADMISSION_LEASE_MS);
    return await db.transaction(async (transaction) => {
      // Serialize admission for one user across every application process.
      await transaction.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${"harness:" + input.actor.userId}, 0))`,
      );
      if (!APPLICATION_SPONSORED_HARNESS_ACCESS) {
        return { ok: false as const, code: "HARNESS_ENTITLEMENT_UNSUPPORTED" as const };
      }

      await transaction
        .delete(harnessAgentAdmissions)
        .where(
          and(
            eq(harnessAgentAdmissions.userId, input.actor.userId),
            lt(harnessAgentAdmissions.expiresAt, windowStartedAt),
            isNull(harnessAgentAdmissions.harnessSessionId),
          ),
        );
      const recent = await transaction
        .select({ id: harnessAgentAdmissions.id })
        .from(harnessAgentAdmissions)
        .where(
          and(
            eq(harnessAgentAdmissions.userId, input.actor.userId),
            gte(harnessAgentAdmissions.createdAt, windowStartedAt),
          ),
        )
        .limit(operationLimit);
      if (recent.length >= operationLimit) {
        return {
          ok: false as const,
          code: "HARNESS_RATE_LIMITED" as const,
          retryAfterSeconds: Math.ceil(rateWindowMs / 1_000),
        };
      }
      const active = await transaction
        .select({ expiresAt: harnessAgentAdmissions.expiresAt })
        .from(harnessAgentAdmissions)
        .where(
          and(
            eq(harnessAgentAdmissions.userId, input.actor.userId),
            isNull(harnessAgentAdmissions.releasedAt),
            or(
              gt(harnessAgentAdmissions.expiresAt, now),
              isNotNull(harnessAgentAdmissions.harnessSessionId),
            ),
          ),
        )
        .limit(HARNESS_MAX_CONCURRENT_OPERATIONS);
      if (active.length >= HARNESS_MAX_CONCURRENT_OPERATIONS) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil(
            ((active[0]?.expiresAt.getTime() ?? leaseExpiresAt.getTime()) - now.getTime()) / 1_000,
          ),
        );
        return {
          ok: false as const,
          code: "HARNESS_CONCURRENCY_LIMIT" as const,
          retryAfterSeconds,
        };
      }
      const leaseId = randomUUID();
      await transaction.insert(harnessAgentAdmissions).values({
        id: leaseId,
        userId: input.actor.userId,
        organizationId: input.actor.organizationId,
        teamId: input.actor.teamId,
        harnessSessionId: input.harnessSessionId,
        operation: input.operation,
        plan: "sponsored",
        createdAt: now,
        expiresAt: leaseExpiresAt,
      });
      return { ok: true as const, leaseId, plan: "sponsored" as const };
    });
  },

  async bindSession(input) {
    const [bound] = await db
      .update(harnessAgentAdmissions)
      .set({ harnessSessionId: input.harnessSessionId })
      .where(
        and(
          eq(harnessAgentAdmissions.id, input.leaseId),
          eq(harnessAgentAdmissions.userId, input.actor.userId),
          or(
            isNull(harnessAgentAdmissions.harnessSessionId),
            eq(harnessAgentAdmissions.harnessSessionId, input.harnessSessionId),
          ),
        ),
      )
      .returning({ id: harnessAgentAdmissions.id });
    if (!bound) throw new Error("Harness admission lease could not be bound to its session");
  },

  async listExpiredBoundSessions(input) {
    if (!Number.isFinite(input.inspectedAt.getTime())) {
      throw new Error("Harness admission inspection timestamp is invalid");
    }
    return await db
      .select({
        harnessSessionId: harnessAgentAdmissions.harnessSessionId,
        leaseId: harnessAgentAdmissions.id,
      })
      .from(harnessAgentAdmissions)
      .where(
        and(
          eq(harnessAgentAdmissions.userId, input.actor.userId),
          input.actor.organizationId === null
            ? isNull(harnessAgentAdmissions.organizationId)
            : eq(harnessAgentAdmissions.organizationId, input.actor.organizationId),
          input.actor.teamId === null
            ? isNull(harnessAgentAdmissions.teamId)
            : eq(harnessAgentAdmissions.teamId, input.actor.teamId),
          isNotNull(harnessAgentAdmissions.harnessSessionId),
          isNull(harnessAgentAdmissions.releasedAt),
          lte(harnessAgentAdmissions.expiresAt, input.inspectedAt),
        ),
      )
      .then((rows) =>
        rows.flatMap((row) =>
          row.harnessSessionId === null
            ? []
            : [{ harnessSessionId: row.harnessSessionId, leaseId: row.leaseId }],
        ),
      );
  },

  async touchSession(input) {
    if (!Number.isFinite(input.touchedAt.getTime())) return;
    await db
      .update(harnessAgentAdmissions)
      .set({ expiresAt: new Date(input.touchedAt.getTime() + HARNESS_ADMISSION_LEASE_MS) })
      .where(
        and(
          eq(harnessAgentAdmissions.userId, input.actor.userId),
          input.actor.organizationId === null
            ? isNull(harnessAgentAdmissions.organizationId)
            : eq(harnessAgentAdmissions.organizationId, input.actor.organizationId),
          input.actor.teamId === null
            ? isNull(harnessAgentAdmissions.teamId)
            : eq(harnessAgentAdmissions.teamId, input.actor.teamId),
          eq(harnessAgentAdmissions.harnessSessionId, input.harnessSessionId),
          isNull(harnessAgentAdmissions.releasedAt),
        ),
      );
  },

  async release(input) {
    await db
      .update(harnessAgentAdmissions)
      .set({ releasedAt: input.releasedAt })
      .where(
        and(
          eq(harnessAgentAdmissions.id, input.leaseId),
          eq(harnessAgentAdmissions.userId, input.actor.userId),
          isNull(harnessAgentAdmissions.releasedAt),
        ),
      );
  },

  async releaseSession(input) {
    const released = await db
      .update(harnessAgentAdmissions)
      .set({ releasedAt: input.releasedAt })
      .where(
        and(
          eq(harnessAgentAdmissions.userId, input.actor.userId),
          eq(harnessAgentAdmissions.harnessSessionId, input.harnessSessionId),
          isNull(harnessAgentAdmissions.releasedAt),
          input.leaseId === undefined ? undefined : eq(harnessAgentAdmissions.id, input.leaseId),
        ),
      )
      .returning({ id: harnessAgentAdmissions.id });
    return released.length > 0;
  },

  async recordRuntimeEvent(input) {
    if (!Number.isFinite(input.eventAt.getTime()) || !Number.isFinite(input.receivedAt.getTime())) {
      throw new Error("Harness runtime event timestamp is invalid");
    }
    await db.transaction(async (transaction) => {
      await transaction.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${"harness-session:" + input.harnessSessionId}, 0))`,
      );
      const [recorded] = await transaction
        .insert(harnessAgentRuntimeEvents)
        .values({
          eventAt: input.eventAt,
          eventId: input.eventId,
          eventType: input.eventType,
          harnessSessionId: input.harnessSessionId,
          receivedAt: input.receivedAt,
        })
        .onConflictDoNothing({ target: harnessAgentRuntimeEvents.eventId })
        .returning({ eventId: harnessAgentRuntimeEvents.eventId });
      // A replay can arrive after newer events. A last-event comparison is not
      // sufficient, and event timestamps are not a total order across Harness
      // workers. The append-only event-id table is the durable replay fence.
      if (!recorded) return;
      const [runtimeState] = await transaction
        .select({
          lastEventAt: harnessAgentRuntimeSessions.lastEventAt,
          lastEventId: harnessAgentRuntimeSessions.lastEventId,
        })
        .from(harnessAgentRuntimeSessions)
        .where(eq(harnessAgentRuntimeSessions.harnessSessionId, input.harnessSessionId))
        .limit(1);
      if (runtimeState) {
        await transaction
          .update(harnessAgentRuntimeSessions)
          .set({
            lastEventAt: input.eventAt,
            lastEventId: input.eventId,
            updatedAt: input.receivedAt,
          })
          .where(eq(harnessAgentRuntimeSessions.harnessSessionId, input.harnessSessionId));
      } else {
        await transaction.insert(harnessAgentRuntimeSessions).values({
          harnessSessionId: input.harnessSessionId,
          lastEventAt: input.eventAt,
          lastEventId: input.eventId,
          updatedAt: input.receivedAt,
        });
      }

      let exactLeaseIsActive = false;
      if (input.leaseId !== undefined) {
        const [bound] = await transaction
          .update(harnessAgentAdmissions)
          .set({ harnessSessionId: input.harnessSessionId })
          .where(
            and(
              eq(harnessAgentAdmissions.id, input.leaseId),
              or(
                isNull(harnessAgentAdmissions.harnessSessionId),
                eq(harnessAgentAdmissions.harnessSessionId, input.harnessSessionId),
              ),
            ),
          )
          .returning({ id: harnessAgentAdmissions.id });
        if (!bound) throw new Error("Harness runtime event lease binding conflicted");
        const [exactLease] = await transaction
          .select({ releasedAt: harnessAgentAdmissions.releasedAt })
          .from(harnessAgentAdmissions)
          .where(eq(harnessAgentAdmissions.id, input.leaseId))
          .limit(1);
        exactLeaseIsActive = exactLease?.releasedAt === null;
        // Never let a stale explicit lease selector fall back to every active
        // lease for the session. The signed callback may be replayed after a
        // later operation has acquired its own lease.
        if (!exactLeaseIsActive) return;
      }

      const compactLifecycleEvent =
        input.eventType === "compaction.requested" || input.eventType === "compaction.completed";
      const terminalEvent = isTerminalHarnessRuntimeEvent(input.eventType);
      if (input.leaseId === undefined && !compactLifecycleEvent && !terminalEvent) return;
      const eligible = and(
        eq(harnessAgentAdmissions.harnessSessionId, input.harnessSessionId),
        isNull(harnessAgentAdmissions.releasedAt),
        input.leaseId !== undefined
          ? eq(harnessAgentAdmissions.id, input.leaseId)
          : and(
              eq(harnessAgentAdmissions.operation, "compact"),
              terminalEvent ? isNotNull(harnessAgentAdmissions.lastRuntimeEventId) : undefined,
            ),
      );
      if (terminalEvent) {
        await transaction
          .update(harnessAgentAdmissions)
          .set({
            lastRuntimeEventAt: input.eventAt,
            lastRuntimeEventId: input.eventId,
            releasedAt: input.receivedAt,
          })
          .where(eligible);
        return;
      }

      await transaction
        .update(harnessAgentAdmissions)
        .set({
          expiresAt: new Date(input.receivedAt.getTime() + HARNESS_ADMISSION_LEASE_MS),
          lastRuntimeEventAt: input.eventAt,
          lastRuntimeEventId: input.eventId,
        })
        .where(eligible);
    });
  },
} satisfies AgentAdmissionPort & AgentRuntimeAdmissionPort;
