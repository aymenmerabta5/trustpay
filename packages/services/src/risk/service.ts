import "server-only";

import { createHash, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  contacts,
  db as defaultDb,
  refunds,
  riskEvents,
  riskRules,
  sessions,
  transfers,
  users,
  verifications,
} from "@repo/database";
import type { AuditPort } from "../ledger/ports";
import type { RiskActor, RiskEvaluationRequest } from "../ledger/contracts";
import { createLedgerService, type LedgerService } from "../ledger/service";
import { isLedgerError } from "../ledger/errors";
import type {
  BlacklistEntry,
  BlacklistKind,
  ChallengeIntentRecord,
  ChallengePayload,
  CreateRuleInput,
  EvaluateRiskRequest,
  ReviewDecision,
  RiskAnalytics,
  RiskAnalyticsPoint,
  RiskEvaluationResult,
  RiskEventRecord,
  RiskPage,
  RiskRuleInsight,
  RiskRuleRecord,
  UpdateRuleInput,
} from "./contracts";
import { RiskError, isRiskError } from "./errors";
import type { OtpPort } from "./ports";
import {
  evaluateRules,
  ruleTypeOf,
  type RiskDecisionValue,
  type RiskRequestLike,
  type RiskRuleLike,
  type RiskSignals,
} from "./pure";

type Database = typeof defaultDb;

export interface RiskServiceDependencies {
  database?: Database;
  now?: () => Date;
  /** Ledger used for holds/posts during review + challenge resume. */
  ledger?: LedgerService;
  /** Defaults to the ledger service's AuditPort (`audit_logs` writer). */
  audit?: AuditPort;
  /** Step-up OTP delivery; defaults to the `verifications`-backed adapter. */
  otp?: OtpPort;
  otpCodeGenerator?: () => string;
}

const BLACKLIST_RULE_CODE = "blacklist_global";
const CHALLENGE_SUBJECT_TYPE = "challenge_intent";
const MAX_OTP_ATTEMPTS = 5;
const DECISIONS: readonly string[] = ["allow", "challenge", "hold", "block"];

function hashOtp(challengeId: string, code: string): string {
  return createHash("sha256").update(`${challengeId}:${code}`).digest("hex");
}

function createVerificationsOtpPort(database: Database): OtpPort {
  const identifier = (challengeId: string) => `risk-challenge:${challengeId}`;
  return {
    async issue({ challengeId, code, expiresAt }) {
      const id = `risk_otp_${challengeId}`;
      await database
        .insert(verifications)
        .values({
          id,
          identifier: identifier(challengeId),
          value: hashOtp(challengeId, code),
          expiresAt,
        })
        .onConflictDoUpdate({
          target: verifications.id,
          set: { value: hashOtp(challengeId, code), expiresAt },
        });
    },
    async verify({ challengeId, code }) {
      const [row] = await database
        .select()
        .from(verifications)
        .where(eq(verifications.identifier, identifier(challengeId)))
        .limit(1);
      if (!row) return false;
      const expected = Buffer.from(row.value);
      const actual = Buffer.from(hashOtp(challengeId, code));
      return expected.length === actual.length && timingSafeEqual(expected, actual);
    },
    async discard(challengeId) {
      await database
        .delete(verifications)
        .where(eq(verifications.identifier, identifier(challengeId)));
    },
  };
}

function persistError(error: unknown): never {
  if (isRiskError(error) || isLedgerError(error)) throw error;
  throw new RiskError("RISK_PERSISTENCE_FAILED", "The risk operation could not be committed", {
    cause: error,
  });
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return persistError(error);
  }
}

function requireActor(actor: RiskActor | null | undefined): RiskActor {
  if (!actor?.userId?.trim()) {
    throw new RiskError("RISK_UNAUTHENTICATED", "Authentication is required");
  }
  return actor;
}

function requireAdmin(actor: RiskActor | null | undefined): RiskActor {
  const checked = requireActor(actor);
  if (checked.role !== "admin" && checked.role !== "superAdmin") {
    throw new RiskError("RISK_FORBIDDEN", "Administrator role is required");
  }
  return checked;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function toRuleRecord(row: typeof riskRules.$inferSelect): RiskRuleRecord {
  const condition =
    row.condition && typeof row.condition === "object" && !Array.isArray(row.condition)
      ? (row.condition as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    scope: row.scope,
    condition,
    ruleType: ruleTypeOf({ ...row, condition }),
    action: row.action,
    scoreContribution: row.scoreContribution,
    enabled: row.enabled,
    priority: row.priority,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toEventRecord(row: typeof riskEvents.$inferSelect): RiskEventRecord {
  const hits = Array.isArray(row.ruleHits)
    ? row.ruleHits
        .filter((hit) => hit && typeof hit === "object")
        .map((hit) => ({
          ruleCode: String(hit.ruleCode ?? ""),
          scoreContribution: Number(hit.scoreContribution ?? 0),
          decision: typeof hit.decision === "string" ? hit.decision : undefined,
        }))
    : [];
  return {
    id: row.id,
    subjectType: row.subjectType,
    subjectId: row.subjectId,
    userId: row.userId,
    ruleId: row.ruleId,
    decision: row.decision,
    score: row.score,
    ruleHits: hits,
    reason: row.reason,
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
    meta:
      row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
        ? (row.meta as Record<string, unknown>)
        : {},
    createdAt: row.createdAt,
  };
}

function cursorWhere(cursor: string | undefined) {
  if (!cursor) return undefined;
  const [iso, id] = cursor.split("|");
  if (!iso || !id) return undefined;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return undefined;
  return sql`((${riskEvents.createdAt}, ${riskEvents.id}) < (${at}, ${id}) OR (${riskEvents.createdAt} < ${at}))`;
}

function ruleCursorWhere(cursor: string | undefined) {
  if (!cursor) return undefined;
  const [iso, id] = cursor.split("|");
  if (!iso || !id) return undefined;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return undefined;
  return sql`((${riskRules.createdAt}, ${riskRules.id}) < (${at}, ${id}) OR (${riskRules.createdAt} < ${at}))`;
}

const ANALYTICS_MIN_DAYS = 7;
const ANALYTICS_MAX_DAYS = 90;

/** UTC day keys for the trailing window, oldest first. */
function analyticsDayKeys(days: number, at: Date): string[] {
  const end = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
  return Array.from({ length: days }, (_, index) =>
    new Date(end - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}

function metaString(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function normalizeChallengePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const type = typeof payload["type"] === "string" ? payload["type"] : "generic";
  if (
    type !== "ledger_post" &&
    type !== "hold_release" &&
    type !== "payment" &&
    type !== "generic"
  ) {
    throw new RiskError("RISK_INVALID_INPUT", "Challenge payload type is invalid");
  }
  return { ...payload, type };
}

export function createRiskService(deps: RiskServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());
  const ledger = deps.ledger ?? createLedgerService({ database });
  const audit: AuditPort = deps.audit ?? { record: (entry) => ledger.record(entry) };
  const otp: OtpPort = deps.otp ?? createVerificationsOtpPort(database);
  const generateCode =
    deps.otpCodeGenerator ?? (() => String(randomInt(0, 1_000_000)).padStart(6, "0"));

  async function auditRecord(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    await persist(() => audit.record(entry));
  }

  async function loadEnabledRules(): Promise<RiskRuleLike[]> {
    return await persist(async () => {
      const rows = await database
        .select()
        .from(riskRules)
        .where(eq(riskRules.enabled, true))
        .orderBy(asc(riskRules.priority), asc(riskRules.createdAt));
      return rows.map((row) => ({
        id: row.id,
        code: row.code,
        scope: row.scope,
        action: row.action,
        scoreContribution: row.scoreContribution,
        enabled: row.enabled,
        priority: row.priority,
        condition:
          row.condition && typeof row.condition === "object" && !Array.isArray(row.condition)
            ? (row.condition as Record<string, unknown>)
            : {},
      }));
    });
  }

  function maxWindowMinutes(rules: readonly RiskRuleLike[]): number {
    let max = 60;
    for (const rule of rules) {
      const value = rule.condition["windowMinutes"];
      if (typeof value === "number" && Number.isFinite(value) && value > max) max = value;
    }
    return Math.min(max, 43_200);
  }

  async function gatherSignals(
    rules: readonly RiskRuleLike[],
    request: RiskRequestLike,
  ): Promise<RiskSignals> {
    const at = now();
    const since = new Date(at.getTime() - maxWindowMinutes(rules) * 60_000);
    const actorId = request.actorUserId ?? null;
    const counterpartyId = request.counterpartyUserId ?? null;
    const empty: RiskSignals = {
      recentPayments: [],
      priorPaymentCountToCounterparty: 0,
      isKnownContact: false,
      recentRefunds: [],
      failedLoginCount: 0,
      deviceIsNew: false,
      actorBanned: false,
      counterpartyBanned: false,
    };
    if (!actorId && !counterpartyId) return empty;

    const userIds = [actorId, counterpartyId].filter((v): v is string => Boolean(v));
    const userRows = userIds.length
      ? await database.select().from(users).where(inArray(users.id, userIds))
      : [];
    const byId = new Map(userRows.map((row) => [row.id, row]));
    if (actorId) {
      request.actorEmail = byId.get(actorId)?.email ?? request.actorEmail ?? null;
    }
    if (counterpartyId) {
      request.counterpartyEmail =
        byId.get(counterpartyId)?.email ?? request.counterpartyEmail ?? null;
    }

    const recentPayments = actorId
      ? (
          await database
            .select({
              amountMinor: transfers.amountMinor,
              createdAt: transfers.createdAt,
              status: transfers.status,
            })
            .from(transfers)
            .where(
              and(
                eq(transfers.senderUserId, actorId),
                eq(transfers.currency, request.currency.toUpperCase()),
                gte(transfers.createdAt, since),
              ),
            )
            .orderBy(desc(transfers.createdAt))
            .limit(500)
        ).filter((row) => row.status !== "failed" && row.status !== "rejected")
      : [];
    const recentRefunds = actorId
      ? await database
          .select({ amountMinor: refunds.amountMinor, createdAt: refunds.createdAt })
          .from(refunds)
          .where(and(eq(refunds.requesterUserId, actorId), gte(refunds.createdAt, since)))
          .orderBy(desc(refunds.createdAt))
          .limit(500)
      : [];

    let priorPaymentCountToCounterparty = 0;
    let isKnownContact = false;
    if (actorId && counterpartyId) {
      const [countRow] = await database
        .select({ total: sql<number>`count(*)` })
        .from(transfers)
        .where(
          and(eq(transfers.senderUserId, actorId), eq(transfers.recipientUserId, counterpartyId)),
        );
      priorPaymentCountToCounterparty = Number(countRow?.total ?? 0);
      const [contact] = await database
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.userId, actorId), eq(contacts.contactUserId, counterpartyId)))
        .limit(1);
      isKnownContact = Boolean(contact);
    }

    let failedLoginCount = 0;
    const metaFailed = request.meta?.["failedLoginCount"];
    if (typeof metaFailed === "number") {
      failedLoginCount = metaFailed;
    } else if (actorId) {
      const [countRow] = await database
        .select({ total: sql<number>`count(*)` })
        .from(riskEvents)
        .where(
          and(
            eq(riskEvents.subjectType, "login"),
            eq(riskEvents.userId, actorId),
            gte(riskEvents.createdAt, since),
          ),
        );
      failedLoginCount = Number(countRow?.total ?? 0);
    }

    let deviceIsNew = false;
    const knownDeviceIds = Array.isArray(request.meta?.["knownDeviceIds"])
      ? (request.meta["knownDeviceIds"] as unknown[]).filter(
          (v): v is string => typeof v === "string",
        )
      : [];
    if (request.deviceId && knownDeviceIds.includes(request.deviceId)) {
      deviceIsNew = false;
    } else if (actorId && (request.ipAddress || request.userAgent || request.deviceId)) {
      const actorSessions = await database
        .select({ ipAddress: sessions.ipAddress, userAgent: sessions.userAgent })
        .from(sessions)
        .where(and(eq(sessions.userId, actorId), sql`${sessions.revokedAt} is null`))
        .limit(20);
      if (actorSessions.length > 0) {
        const known =
          (request.ipAddress != null &&
            actorSessions.some((s) => s.ipAddress === request.ipAddress)) ||
          (request.userAgent != null &&
            actorSessions.some((s) => s.userAgent === request.userAgent));
        deviceIsNew = !known;
      }
    }

    return {
      recentPayments,
      priorPaymentCountToCounterparty,
      isKnownContact,
      recentRefunds,
      failedLoginCount,
      deviceIsNew,
      actorBanned: actorId ? byId.get(actorId)?.banned === true : false,
      counterpartyBanned: counterpartyId ? byId.get(counterpartyId)?.banned === true : false,
    };
  }

  async function evaluateInternal(input: EvaluateRiskRequest): Promise<RiskEvaluationResult> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) {
      throw new RiskError("RISK_INVALID_INPUT", "amountMinor must be a non-negative integer");
    }
    if (!input.action?.trim()) {
      throw new RiskError("RISK_INVALID_INPUT", "action is required");
    }
    return await persist(async () => {
      const rules = await loadEnabledRules();
      const request: RiskRequestLike = {
        action: input.action.trim(),
        actorUserId: input.actorUserId ?? undefined,
        counterpartyUserId: input.counterpartyUserId ?? undefined,
        currency: input.currency.trim().toUpperCase(),
        amountMinor: input.amountMinor,
        ipAddress: input.ipAddress ?? undefined,
        userAgent: input.userAgent ?? undefined,
        deviceId: typeof input.meta?.["deviceId"] === "string" ? input.meta["deviceId"] : undefined,
        meta: input.meta,
      };
      const signals = await gatherSignals(rules, request);
      const evaluation = evaluateRules({ rules, request, signals, now: now() });
      const shouldPersist =
        evaluation.decision !== "allow" || input.meta?.["persistEvent"] === true;
      let eventId: string | null = null;
      if (shouldPersist) {
        const winner = evaluation.ruleHits[0];
        const [row] = await database
          .insert(riskEvents)
          .values({
            subjectType: input.action.trim(),
            subjectId:
              input.subjectId ??
              metaString(input.meta ?? {}, "subjectId") ??
              metaString(input.meta ?? {}, "paymentRef"),
            userId: input.actorUserId ?? null,
            ruleId: winner?.ruleId && isUuid(winner.ruleId) ? winner.ruleId : null,
            decision: evaluation.decision,
            score: evaluation.score,
            ruleHits: evaluation.ruleHits.map((hit) => ({
              ruleCode: hit.ruleCode,
              scoreContribution: hit.scoreContribution,
              decision: hit.decision,
            })),
            reason: evaluation.reason,
            ipAddress: input.ipAddress ?? null,
            userAgent: input.userAgent ?? null,
            labRunId: metaString(input.meta ?? {}, "labRunId"),
            meta: {
              ...input.meta,
              kind: "evaluation",
              request: {
                action: request.action,
                actorUserId: request.actorUserId ?? null,
                counterpartyUserId: request.counterpartyUserId ?? null,
                currency: request.currency,
                amountMinor: request.amountMinor,
                ipAddress: request.ipAddress ?? null,
              },
              signals: {
                recentPaymentCount: signals.recentPayments.length,
                recentRefundCount: signals.recentRefunds.length,
                priorPaymentCountToCounterparty: signals.priorPaymentCountToCounterparty,
                isKnownContact: signals.isKnownContact,
                failedLoginCount: signals.failedLoginCount,
                deviceIsNew: signals.deviceIsNew,
                actorBanned: signals.actorBanned,
                counterpartyBanned: signals.counterpartyBanned,
              },
            },
          })
          .returning({ id: riskEvents.id });
        eventId = row!.id;
      }
      return {
        decision: evaluation.decision,
        score: evaluation.score,
        ruleHits: evaluation.ruleHits.map((hit) => ({
          ruleCode: hit.ruleCode,
          scoreContribution: hit.scoreContribution,
          decision: hit.decision,
        })),
        reason: evaluation.reason,
        eventId,
      };
    });
  }

  const service = {
    /** Real RiskPort implementation (allow-all stub replacement). */
    async evaluate(input: RiskEvaluationRequest): Promise<{
      decision: RiskDecisionValue;
      score: number;
      ruleHits: readonly { ruleCode: string; scoreContribution: number; decision?: string }[];
      reason?: string;
    }> {
      const result = await evaluateInternal(input);
      return {
        decision: result.decision,
        score: result.score,
        ruleHits: result.ruleHits,
        reason: result.reason ?? undefined,
      };
    },

    evaluateWithEvent(input: EvaluateRiskRequest): Promise<RiskEvaluationResult> {
      return evaluateInternal(input);
    },

    async listRules(
      actor: RiskActor,
      input: { limit?: number; cursor?: string; scope?: string; enabledOnly?: boolean } = {},
    ): Promise<RiskPage<RiskRuleRecord>> {
      requireAdmin(actor);
      return await persist(async () => {
        const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
        const conditions = [];
        if (input.scope) conditions.push(eq(riskRules.scope, input.scope));
        if (input.enabledOnly) conditions.push(eq(riskRules.enabled, true));
        const cw = ruleCursorWhere(input.cursor);
        if (cw) conditions.push(cw);
        const rows = await database
          .select()
          .from(riskRules)
          .where(conditions.length ? and(...conditions) : undefined)
          .orderBy(desc(riskRules.createdAt), desc(riskRules.id))
          .limit(limit + 1);
        const items = rows.slice(0, limit).map(toRuleRecord);
        const last = items.at(-1);
        return {
          items,
          nextCursor:
            rows.length > limit && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
        };
      });
    },

    async createRule(actor: RiskActor, input: CreateRuleInput): Promise<RiskRuleRecord> {
      const admin = requireAdmin(actor);
      if (!input.code.trim() || !input.name.trim() || !input.scope.trim()) {
        throw new RiskError("RISK_INVALID_INPUT", "code, name and scope are required");
      }
      if (!DECISIONS.includes(input.action)) {
        throw new RiskError("RISK_INVALID_INPUT", "action is invalid");
      }
      return await persist(async () => {
        const [existing] = await database
          .select({ id: riskRules.id })
          .from(riskRules)
          .where(eq(riskRules.code, input.code.trim()))
          .limit(1);
        if (existing) throw new RiskError("RISK_CONFLICT", "A rule with this code already exists");
        const [row] = await database
          .insert(riskRules)
          .values({
            code: input.code.trim(),
            name: input.name.trim(),
            description: input.description?.trim() ? input.description.trim() : null,
            scope: input.scope.trim(),
            condition: input.condition ?? {},
            action: input.action,
            scoreContribution: input.scoreContribution ?? 0,
            priority: input.priority ?? 100,
            createdById: admin.userId,
          })
          .returning();
        await auditRecord({
          actorUserId: admin.userId,
          action: "risk.rule_created",
          entityType: "risk_rule",
          entityId: row!.id,
          meta: { code: row!.code },
        });
        return toRuleRecord(row!);
      });
    },

    async updateRule(actor: RiskActor, input: UpdateRuleInput): Promise<RiskRuleRecord> {
      const admin = requireAdmin(actor);
      if (input.action !== undefined && !DECISIONS.includes(input.action)) {
        throw new RiskError("RISK_INVALID_INPUT", "action is invalid");
      }
      return await persist(async () => {
        const patch: Partial<typeof riskRules.$inferInsert> = { updatedAt: now() };
        if (input.name !== undefined) patch.name = input.name.trim();
        if (input.description !== undefined)
          patch.description = input.description?.trim() ? input.description.trim() : null;
        if (input.scope !== undefined) patch.scope = input.scope.trim();
        if (input.condition !== undefined) patch.condition = input.condition;
        if (input.action !== undefined) patch.action = input.action;
        if (input.scoreContribution !== undefined)
          patch.scoreContribution = input.scoreContribution;
        if (input.enabled !== undefined) patch.enabled = input.enabled;
        if (input.priority !== undefined) patch.priority = input.priority;
        const [row] = await database
          .update(riskRules)
          .set(patch)
          .where(eq(riskRules.id, input.ruleId))
          .returning();
        if (!row) throw new RiskError("RISK_RULE_NOT_FOUND", "Risk rule was not found");
        await auditRecord({
          actorUserId: admin.userId,
          action: "risk.rule_updated",
          entityType: "risk_rule",
          entityId: row.id,
          meta: { code: row.code, enabled: row.enabled },
        });
        return toRuleRecord(row);
      });
    },

    async deleteRule(actor: RiskActor, ruleId: string): Promise<{ deleted: boolean }> {
      const admin = requireAdmin(actor);
      return await persist(async () => {
        const [row] = await database
          .select({ code: riskRules.code })
          .from(riskRules)
          .where(eq(riskRules.id, ruleId))
          .limit(1);
        if (!row) throw new RiskError("RISK_RULE_NOT_FOUND", "Risk rule was not found");
        if (row.code === BLACKLIST_RULE_CODE) {
          throw new RiskError(
            "RISK_CONFLICT",
            "The global blacklist rule cannot be deleted; remove entries instead",
          );
        }
        await database.delete(riskRules).where(eq(riskRules.id, ruleId));
        await auditRecord({
          actorUserId: admin.userId,
          action: "risk.rule_deleted",
          entityType: "risk_rule",
          entityId: ruleId,
          meta: { code: row.code },
        });
        return { deleted: true };
      });
    },

    async listRiskEvents(
      actor: RiskActor,
      input: { limit?: number; cursor?: string; userId?: string; decision?: string } = {},
    ): Promise<RiskPage<RiskEventRecord>> {
      const checked = requireActor(actor);
      const isAdmin = checked.role === "admin" || checked.role === "superAdmin";
      if (!isAdmin && input.userId && input.userId !== checked.userId) {
        throw new RiskError("RISK_FORBIDDEN", "Users can only list their own risk events");
      }
      return await persist(async () => {
        const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
        const conditions = [];
        const effectiveUserId = isAdmin ? input.userId : (input.userId ?? checked.userId);
        if (effectiveUserId) conditions.push(eq(riskEvents.userId, effectiveUserId));
        if (input.decision) conditions.push(eq(riskEvents.decision, input.decision));
        conditions.push(sql`${riskEvents.meta} ->> 'kind' is distinct from 'challenge_intent'`);
        const cw = cursorWhere(input.cursor);
        if (cw) conditions.push(cw);
        const rows = await database
          .select()
          .from(riskEvents)
          .where(and(...conditions))
          .orderBy(desc(riskEvents.createdAt), desc(riskEvents.id))
          .limit(limit + 1);
        const items = rows.slice(0, limit).map(toEventRecord);
        const last = items.at(-1);
        return {
          items,
          nextCursor:
            rows.length > limit && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
        };
      });
    },

    async listFraudQueue(
      actor: RiskActor,
      input: { limit?: number; cursor?: string; decision?: string } = {},
    ): Promise<RiskPage<RiskEventRecord>> {
      requireAdmin(actor);
      return await persist(async () => {
        const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
        const conditions = [
          sql`${riskEvents.meta} ->> 'reviewedAt' is null`,
          sql`${riskEvents.meta} ->> 'kind' is distinct from 'challenge_intent'`,
        ];
        if (input.decision) {
          conditions.push(eq(riskEvents.decision, input.decision));
        } else {
          conditions.push(inArray(riskEvents.decision, ["hold", "challenge", "block"]));
        }
        const cw = cursorWhere(input.cursor);
        if (cw) conditions.push(cw);
        const rows = await database
          .select()
          .from(riskEvents)
          .where(and(...conditions))
          .orderBy(desc(riskEvents.createdAt), desc(riskEvents.id))
          .limit(limit + 1);
        const items = rows.slice(0, limit).map(toEventRecord);
        const last = items.at(-1);
        return {
          items,
          nextCursor:
            rows.length > limit && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
        };
      });
    },

    async getAnalytics(actor: RiskActor, input: { days?: number } = {}): Promise<RiskAnalytics> {
      requireAdmin(actor);
      const days = Math.min(Math.max(input.days ?? 30, ANALYTICS_MIN_DAYS), ANALYTICS_MAX_DAYS);
      return await persist(async () => {
        const at = now();
        const dayKeys = analyticsDayKeys(days, at);
        const from = new Date(`${dayKeys[0]}T00:00:00.000Z`);
        const notChallengeIntent = sql`${riskEvents.meta} ->> 'kind' is distinct from 'challenge_intent'`;
        const dayExpression = sql<string>`to_char(date_trunc('day', ${riskEvents.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`;

        const dayRows = await database
          .select({
            date: dayExpression,
            allow: sql<string>`count(*) filter (where ${riskEvents.decision} = 'allow')`,
            challenge: sql<string>`count(*) filter (where ${riskEvents.decision} = 'challenge')`,
            hold: sql<string>`count(*) filter (where ${riskEvents.decision} = 'hold')`,
            block: sql<string>`count(*) filter (where ${riskEvents.decision} = 'block')`,
          })
          .from(riskEvents)
          .where(and(gte(riskEvents.createdAt, from), notChallengeIntent))
          .groupBy(sql`1`)
          .orderBy(sql`1`);

        const byDay = new Map<string, RiskAnalyticsPoint>(
          dayRows.map((row) => [
            row.date,
            {
              date: row.date,
              allow: Number(row.allow),
              challenge: Number(row.challenge),
              hold: Number(row.hold),
              block: Number(row.block),
            },
          ]),
        );
        const series = dayKeys.map(
          (date) => byDay.get(date) ?? { date, allow: 0, challenge: 0, hold: 0, block: 0 },
        );

        const [pendingRow] = await database
          .select({ total: sql<string>`count(*)` })
          .from(riskEvents)
          .where(
            and(
              sql`${riskEvents.meta} ->> 'reviewedAt' is null`,
              notChallengeIntent,
              inArray(riskEvents.decision, ["hold", "challenge", "block"]),
            ),
          );

        const ruleResult = await database.execute(sql`
          select hit ->> 'ruleCode' as "ruleCode",
                 count(*)::int as "count",
                 count(*) filter (where ${riskEvents.decision} = 'block')::int as "block",
                 count(*) filter (where ${riskEvents.decision} = 'hold')::int as "hold"
          from ${riskEvents}, jsonb_array_elements(${riskEvents.ruleHits}) as hit
          where ${riskEvents.createdAt} >= ${from}
            and ${riskEvents.meta} ->> 'kind' is distinct from 'challenge_intent'
          group by 1
          order by count(*) desc
          limit 6
        `);
        const topRules: RiskRuleInsight[] = (
          ruleResult.rows as {
            ruleCode: string | null;
            count: number;
            block: number;
            hold: number;
          }[]
        )
          .filter((row) => Boolean(row.ruleCode))
          .map((row) => ({
            ruleCode: row.ruleCode ?? "unknown",
            count: Number(row.count),
            block: Number(row.block),
            hold: Number(row.hold),
          }));

        const recentRows = await database
          .select()
          .from(riskEvents)
          .where(and(gte(riskEvents.createdAt, from), notChallengeIntent))
          .orderBy(desc(riskEvents.createdAt), desc(riskEvents.id))
          .limit(6);

        const totals = series.reduce(
          (sum, point) => ({
            total: sum.total + point.allow + point.challenge + point.hold + point.block,
            allow: sum.allow + point.allow,
            challenge: sum.challenge + point.challenge,
            hold: sum.hold + point.hold,
            block: sum.block + point.block,
            pendingReview: 0,
          }),
          { total: 0, allow: 0, challenge: 0, hold: 0, block: 0, pendingReview: 0 },
        );
        totals.pendingReview = Number(pendingRow?.total ?? 0);

        return {
          days,
          totals,
          series,
          topRules,
          recent: recentRows.map(toEventRecord),
        };
      });
    },

    async reviewRiskEvent(
      actor: RiskActor,
      input: { eventId: string; decision: ReviewDecision; note?: string },
    ): Promise<RiskEventRecord> {
      const admin = requireAdmin(actor);
      return await persist(async () => {
        const [existing] = await database
          .select()
          .from(riskEvents)
          .where(eq(riskEvents.id, input.eventId))
          .limit(1);
        if (!existing) throw new RiskError("RISK_EVENT_NOT_FOUND", "Risk event was not found");
        const existingMeta = toEventRecord(existing).meta;
        if (metaString(existingMeta, "reviewedAt")) {
          throw new RiskError("RISK_CONFLICT", "Risk event has already been reviewed");
        }

        let holdAction: string | null = null;
        const holdId = metaString(existingMeta, "holdId");
        if (holdId) {
          try {
            const destinationWalletId = metaString(existingMeta, "destinationWalletId");
            if (input.decision === "allow" && destinationWalletId) {
              await ledger.captureHold({
                holdId,
                destinationWalletId,
                idempotencyKey: `risk-review-${existing.id}`,
                actorUserId: admin.userId,
              });
              holdAction = "captured";
            } else {
              // Approve without a capture destination, and reject/dismiss:
              // release the reservation (money stays with / returns to sender).
              await ledger.releaseHold(holdId, admin.userId);
              holdAction = "released";
            }
          } catch (error) {
            if (isLedgerError(error) && error.code === "LEDGER_HOLD_NOT_ACTIVE") {
              holdAction = "already_inactive";
            } else {
              throw error;
            }
          }
        }

        const reviewedAt = now();
        const nextDecision =
          input.decision === "allow" || input.decision === "dismiss" ? "allow" : "block";
        const nextMeta: Record<string, unknown> = {
          ...existingMeta,
          originalDecision: existing.decision,
          reviewedAt: reviewedAt.toISOString(),
          reviewedBy: admin.userId,
          reviewDecision: input.decision,
          reviewNote: input.note?.trim() ? input.note.trim() : null,
          holdAction,
        };
        const [row] = await database
          .update(riskEvents)
          .set({
            decision: nextDecision,
            reason: input.note?.trim() ? input.note.trim() : existing.reason,
            meta: nextMeta,
          })
          .where(
            and(eq(riskEvents.id, existing.id), sql`${riskEvents.meta} ->> 'reviewedAt' is null`),
          )
          .returning();
        if (!row) throw new RiskError("RISK_CONFLICT", "Risk event has already been reviewed");
        await auditRecord({
          actorUserId: admin.userId,
          action: "risk.event_reviewed",
          entityType: "risk_event",
          entityId: row.id,
          meta: {
            decision: input.decision,
            originalDecision: existing.decision,
            holdAction,
            note: input.note?.trim() ? input.note.trim() : null,
          },
        });
        return toEventRecord(row);
      });
    },

    async listBlacklist(actor: RiskActor): Promise<BlacklistEntry[]> {
      requireAdmin(actor);
      return await persist(async () => {
        const [rule] = await database
          .select()
          .from(riskRules)
          .where(eq(riskRules.code, BLACKLIST_RULE_CODE))
          .limit(1);
        if (!rule) return [];
        return parseBlacklistEntries(rule.condition);
      });
    },

    async addBlacklistEntry(actor: RiskActor, entry: BlacklistEntry): Promise<BlacklistEntry> {
      const admin = requireAdmin(actor);
      const normalized = normalizeBlacklistEntry(entry);
      return await persist(async () => {
        const [rule] = await database
          .select()
          .from(riskRules)
          .where(eq(riskRules.code, BLACKLIST_RULE_CODE))
          .limit(1);
        if (!rule) {
          await database.insert(riskRules).values({
            code: BLACKLIST_RULE_CODE,
            name: "Blacklist",
            description: "Blocked users, emails, devices and IPs.",
            scope: "*",
            condition: { type: "blacklist", entries: [normalized] },
            action: "block",
            scoreContribution: 100,
            priority: 1,
            createdById: admin.userId,
          });
        } else {
          const entries = parseBlacklistEntries(rule.condition);
          if (entries.some((e) => sameBlacklistEntry(e, normalized))) {
            throw new RiskError("RISK_CONFLICT", "Blacklist entry already exists");
          }
          await database
            .update(riskRules)
            .set({
              condition: { type: "blacklist", entries: [...entries, normalized] },
              updatedAt: now(),
            })
            .where(eq(riskRules.id, rule.id));
        }
        await auditRecord({
          actorUserId: admin.userId,
          action: "risk.blacklist_entry_added",
          entityType: "risk_rule",
          entityId: rule?.id ?? null,
          meta: { kind: normalized.kind, value: normalized.value },
        });
        return normalized;
      });
    },

    async removeBlacklistEntry(
      actor: RiskActor,
      entry: BlacklistEntry,
    ): Promise<{ removed: boolean }> {
      const admin = requireAdmin(actor);
      const normalized = normalizeBlacklistEntry(entry);
      return await persist(async () => {
        const [rule] = await database
          .select()
          .from(riskRules)
          .where(eq(riskRules.code, BLACKLIST_RULE_CODE))
          .limit(1);
        if (!rule) return { removed: false };
        const entries = parseBlacklistEntries(rule.condition);
        const next = entries.filter((e) => !sameBlacklistEntry(e, normalized));
        if (next.length === entries.length) return { removed: false };
        await database
          .update(riskRules)
          .set({ condition: { type: "blacklist", entries: next }, updatedAt: now() })
          .where(eq(riskRules.id, rule.id));
        await auditRecord({
          actorUserId: admin.userId,
          action: "risk.blacklist_entry_removed",
          entityType: "risk_rule",
          entityId: rule.id,
          meta: { kind: normalized.kind, value: normalized.value },
        });
        return { removed: true };
      });
    },

    async setAccountLocked(
      actor: RiskActor,
      input: { userId: string; locked: boolean; reason?: string },
    ): Promise<{ userId: string; locked: boolean; banned: boolean }> {
      const admin = requireAdmin(actor);
      if (input.locked && input.userId === admin.userId) {
        throw new RiskError("RISK_INVALID_INPUT", "Administrators cannot lock their own account");
      }
      return await persist(async () => {
        const [row] = await database
          .update(users)
          .set({
            banned: input.locked,
            banReason: input.locked
              ? input.reason?.trim()
                ? input.reason.trim()
                : "RISK_LOCKED"
              : null,
            banExpires: null,
            updatedAt: now(),
          })
          .where(eq(users.id, input.userId))
          .returning({ id: users.id, banned: users.banned });
        if (!row) throw new RiskError("RISK_ACCOUNT_NOT_FOUND", "Account was not found");
        await auditRecord({
          actorUserId: admin.userId,
          action: input.locked ? "risk.account_locked" : "risk.account_unlocked",
          entityType: "user",
          entityId: input.userId,
          meta: { reason: input.reason?.trim() ? input.reason.trim() : null },
        });
        return { userId: row.id, locked: input.locked, banned: row.banned === true };
      });
    },

    async createChallengeIntent(
      actor: RiskActor,
      input: {
        request: EvaluateRiskRequest;
        payload: ChallengePayload | Record<string, unknown>;
        ttlMinutes?: number;
        idempotencyKey?: string;
        evaluation?: RiskEvaluationResult;
      },
    ): Promise<ChallengeIntentRecord & { otpCode: string | null }> {
      const checked = requireActor(actor);
      const payload = normalizeChallengePayload(input.payload as Record<string, unknown>);
      const ttlMinutes = Math.min(Math.max(input.ttlMinutes ?? 10, 1), 60);
      return await persist(async () => {
        if (input.idempotencyKey) {
          const [existing] = await database
            .select()
            .from(riskEvents)
            .where(
              and(
                eq(riskEvents.subjectType, CHALLENGE_SUBJECT_TYPE),
                sql`${riskEvents.meta} ->> 'idempotencyKey' = ${input.idempotencyKey}`,
              ),
            )
            .limit(1);
          if (existing) return { ...toChallengeRecord(existing), otpCode: null };
        }
        const expiresAt = new Date(now().getTime() + ttlMinutes * 60_000);
        const evaluation = input.evaluation;
        const [row] = await database
          .insert(riskEvents)
          .values({
            subjectType: CHALLENGE_SUBJECT_TYPE,
            subjectId: input.request.subjectId ?? null,
            userId: checked.userId,
            decision: "challenge",
            score: evaluation?.score ?? 0,
            ruleHits: (evaluation?.ruleHits ?? []).map((hit) => ({
              ruleCode: hit.ruleCode,
              scoreContribution: hit.scoreContribution,
              decision: hit.decision,
            })),
            reason: evaluation?.reason ?? null,
            ipAddress: input.request.ipAddress ?? null,
            userAgent: input.request.userAgent ?? null,
            meta: {
              kind: "challenge_intent",
              status: "pending",
              payload,
              request: {
                action: input.request.action,
                actorUserId: input.request.actorUserId ?? checked.userId,
                counterpartyUserId: input.request.counterpartyUserId ?? null,
                currency: input.request.currency,
                amountMinor: input.request.amountMinor,
              },
              idempotencyKey: input.idempotencyKey ?? null,
              expiresAt: expiresAt.toISOString(),
              attempts: 0,
            },
          })
          .returning();
        const code = generateCode();
        await otp.issue({ challengeId: row!.id, userId: checked.userId, code, expiresAt });
        await auditRecord({
          actorUserId: checked.userId,
          action: "risk.challenge_created",
          entityType: "risk_event",
          entityId: row!.id,
          meta: { payloadType: payload["type"] ?? "generic" },
        });
        return { ...toChallengeRecord(row!), otpCode: code };
      });
    },

    async getChallengeIntent(
      actor: RiskActor,
      challengeId: string,
    ): Promise<ChallengeIntentRecord> {
      const checked = requireActor(actor);
      return await persist(async () => {
        const [row] = await database
          .select()
          .from(riskEvents)
          .where(eq(riskEvents.id, challengeId))
          .limit(1);
        if (!row || row.subjectType !== CHALLENGE_SUBJECT_TYPE) {
          throw new RiskError("RISK_CHALLENGE_NOT_FOUND", "Challenge was not found");
        }
        const isAdmin = checked.role === "admin" || checked.role === "superAdmin";
        if (!isAdmin && row.userId !== checked.userId) {
          throw new RiskError("RISK_FORBIDDEN", "Challenge belongs to another user");
        }
        const record = await refreshChallengeExpiry(database, row, now);
        return toChallengeRecord(record);
      });
    },

    async verifyChallenge(
      actor: RiskActor,
      input: {
        challengeId: string;
        code: string;
        /** Optional in-process resume hook (A04/A05); overrides payload execution. */
        resume?: (payload: Record<string, unknown>) => Promise<{ referenceId: string | null }>;
      },
    ): Promise<{
      challengeId: string;
      verified: boolean;
      alreadyConsumed: boolean;
      resumed: boolean;
      status: string;
      referenceId: string | null;
    }> {
      const checked = requireActor(actor);
      if (!/^\d{6}$/.test(input.code.trim())) {
        throw new RiskError("RISK_INVALID_INPUT", "A 6-digit code is required");
      }
      // Phase 1: lock + ownership/status/expiry checks.
      const phase1 = await persist(() =>
        database.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(riskEvents)
            .where(eq(riskEvents.id, input.challengeId))
            .for("update");
          if (!row || row.subjectType !== CHALLENGE_SUBJECT_TYPE) {
            throw new RiskError("RISK_CHALLENGE_NOT_FOUND", "Challenge was not found");
          }
          if (row.userId !== checked.userId) {
            throw new RiskError("RISK_FORBIDDEN", "Challenge belongs to another user");
          }
          const record = toChallengeRecord(row);
          if (record.status === "consumed") return { kind: "consumed" as const, record };
          if (record.status === "locked") return { kind: "locked" as const, record };
          if (record.expiresAt && record.expiresAt.getTime() <= now().getTime()) {
            const nextMeta = { ...(row.meta as Record<string, unknown>), status: "expired" };
            await tx.update(riskEvents).set({ meta: nextMeta }).where(eq(riskEvents.id, row.id));
            return { kind: "expired" as const, record };
          }
          return { kind: "pending" as const, record };
        }),
      );
      if (phase1.kind === "consumed") {
        const resumeResult = phase1.record.payload["resumeResult"] as
          | { referenceId?: string | null }
          | undefined;
        // Payload snapshot lives in meta.payload; resumeResult is stored alongside it.
        const stored = phase1.record as ChallengeIntentRecord & {
          resumeReferenceId?: string | null;
        };
        return {
          challengeId: phase1.record.challengeId,
          verified: true,
          alreadyConsumed: true,
          resumed: false,
          status: "consumed",
          referenceId: stored.resumeReferenceId ?? resumeResult?.referenceId ?? null,
        };
      }
      if (phase1.kind === "locked") {
        throw new RiskError("RISK_CHALLENGE_LOCKED", "Challenge is locked after too many attempts");
      }
      if (phase1.kind === "expired") {
        throw new RiskError("RISK_CHALLENGE_EXPIRED", "Challenge has expired");
      }

      // Phase 2: OTP check (outside the row lock).
      const ok = await persist(() =>
        otp.verify({
          challengeId: input.challengeId,
          userId: checked.userId,
          code: input.code.trim(),
        }),
      );
      if (!ok) {
        await persist(() =>
          database.transaction(async (tx) => {
            const [row] = await tx
              .select()
              .from(riskEvents)
              .where(eq(riskEvents.id, input.challengeId))
              .for("update");
            if (!row) return;
            const meta = (row.meta ?? {}) as Record<string, unknown>;
            const attempts = (typeof meta["attempts"] === "number" ? meta["attempts"] : 0) + 1;
            await tx
              .update(riskEvents)
              .set({
                meta: {
                  ...meta,
                  attempts,
                  status: attempts >= MAX_OTP_ATTEMPTS ? "locked" : "pending",
                },
              })
              .where(eq(riskEvents.id, row.id));
          }),
        );
        throw new RiskError("RISK_OTP_INVALID", "The code is invalid");
      }

      // Phase 3: consume exactly once.
      const consumed = await persist(() =>
        database.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(riskEvents)
            .where(eq(riskEvents.id, input.challengeId))
            .for("update");
          if (!row) throw new RiskError("RISK_CHALLENGE_NOT_FOUND", "Challenge was not found");
          const meta = (row.meta ?? {}) as Record<string, unknown>;
          if (meta["status"] === "consumed")
            return { already: true, payload: {} as Record<string, unknown> };
          if (meta["status"] !== "pending") {
            throw new RiskError("RISK_CONFLICT", "Challenge is no longer pending");
          }
          const payload =
            meta["payload"] && typeof meta["payload"] === "object"
              ? (meta["payload"] as Record<string, unknown>)
              : {};
          await tx
            .update(riskEvents)
            .set({
              meta: { ...meta, status: "consumed", consumedAt: now().toISOString() },
            })
            .where(eq(riskEvents.id, row.id));
          await tx
            .delete(verifications)
            .where(eq(verifications.identifier, `risk-challenge:${row.id}`));
          return { already: false, payload };
        }),
      );
      if (consumed.already) {
        return {
          challengeId: input.challengeId,
          verified: true,
          alreadyConsumed: true,
          resumed: false,
          status: "consumed",
          referenceId: null,
        };
      }

      // Phase 4: execute the resume payload exactly once (post-consumption).
      let resumed = false;
      let referenceId: string | null = null;
      if (input.resume) {
        const result = await input.resume(consumed.payload);
        resumed = true;
        referenceId = result.referenceId;
      } else {
        const result = await executeChallengePayload(ledger, consumed.payload, checked.userId);
        resumed = result.resumed;
        referenceId = result.referenceId;
      }
      await persist(async () => {
        const [row] = await database
          .select()
          .from(riskEvents)
          .where(eq(riskEvents.id, input.challengeId))
          .limit(1);
        if (!row) return;
        const meta = (row.meta ?? {}) as Record<string, unknown>;
        await database
          .update(riskEvents)
          .set({
            meta: {
              ...meta,
              resumeReferenceId: referenceId,
              resumeResult: { resumed, referenceId, at: now().toISOString() },
            },
          })
          .where(eq(riskEvents.id, row.id));
      }).catch(() => undefined);
      await auditRecord({
        actorUserId: checked.userId,
        action: "risk.challenge_verified",
        entityType: "risk_event",
        entityId: input.challengeId,
        meta: { resumed, referenceId },
      });
      return {
        challengeId: input.challengeId,
        verified: true,
        alreadyConsumed: false,
        resumed,
        status: "consumed",
        referenceId,
      };
    },

    /**
     * Enforcement helper for A04/A05/A03/A07: apply an evaluation decision.
     * allow -> no-op; challenge -> creates a resumable OTP intent; hold ->
     * creates a wallet hold; block -> throws RISK_BLOCKED with machine meta.
     */
    async applyDecision(
      actor: RiskActor,
      evaluation: RiskEvaluationResult,
      input: {
        request: EvaluateRiskRequest;
        walletId?: string;
        amountMinor?: number;
        currency?: string;
        destinationWalletId?: string;
        challengePayload?: ChallengePayload | Record<string, unknown>;
        holdIdempotencyKey?: string;
      },
    ): Promise<
      | { decision: "allow" }
      | { decision: "challenge"; challenge: ChallengeIntentRecord & { otpCode: string | null } }
      | { decision: "hold"; holdId: string }
    > {
      const checked = requireActor(actor);
      if (evaluation.decision === "block") {
        throw new RiskError("RISK_BLOCKED", "The operation was blocked by risk policy", {
          meta: {
            reason: evaluation.reason,
            ruleHits: evaluation.ruleHits,
            eventId: evaluation.eventId,
          },
        });
      }
      if (evaluation.decision === "allow") return { decision: "allow" };
      if (evaluation.decision === "challenge") {
        const challenge = await service.createChallengeIntent(checked, {
          request: input.request,
          payload: input.challengePayload ?? { type: "generic" },
          evaluation,
        });
        return { decision: "challenge", challenge };
      }
      // hold
      if (!input.walletId || !input.amountMinor || !input.currency) {
        throw new RiskError(
          "RISK_INVALID_INPUT",
          "A wallet, amount and currency are required to hold funds",
        );
      }
      const hold = await persist(() =>
        ledger.createHold({
          walletId: input.walletId!,
          amountMinor: input.amountMinor!,
          currency: input.currency!,
          reason: `risk:${evaluation.reason ?? "hold"}`,
          idempotencyKey:
            input.holdIdempotencyKey ??
            (evaluation.eventId ? `risk-hold-${evaluation.eventId}` : `risk-hold-${randomUUID()}`),
          actorUserId: checked.userId,
        }),
      );
      if (evaluation.eventId) {
        await persist(async () => {
          const [row] = await database
            .select()
            .from(riskEvents)
            .where(eq(riskEvents.id, evaluation.eventId!))
            .limit(1);
          if (!row) return;
          await database
            .update(riskEvents)
            .set({
              meta: {
                ...(row.meta as Record<string, unknown>),
                holdId: hold.id,
                destinationWalletId: input.destinationWalletId ?? null,
              },
            })
            .where(eq(riskEvents.id, row.id));
        }).catch(() => undefined);
      }
      return { decision: "hold", holdId: hold.id };
    },
  };

  return service;
}

export type RiskService = ReturnType<typeof createRiskService>;

export function createRiskPort(deps: RiskServiceDependencies = {}) {
  const service = createRiskService(deps);
  return {
    service,
    evaluate: (input: RiskEvaluationRequest) => service.evaluate(input),
  };
}

function parseBlacklistEntries(condition: Record<string, unknown>): BlacklistEntry[] {
  const raw = condition["entries"];
  if (!Array.isArray(raw)) return [];
  const out: BlacklistEntry[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const kind = (item as BlacklistEntry).kind;
    const value = (item as BlacklistEntry).value;
    if (
      (kind === "user" || kind === "email" || kind === "device" || kind === "ip") &&
      typeof value === "string" &&
      value.trim()
    ) {
      out.push({ kind, value: kind === "email" ? value.trim().toLowerCase() : value.trim() });
    }
  }
  return out;
}

function normalizeBlacklistEntry(entry: BlacklistEntry): BlacklistEntry {
  const kinds: BlacklistKind[] = ["user", "email", "device", "ip"];
  if (!kinds.includes(entry.kind) || !entry.value?.trim()) {
    throw new RiskError("RISK_INVALID_INPUT", "Blacklist kind and value are required");
  }
  return {
    kind: entry.kind,
    value: entry.kind === "email" ? entry.value.trim().toLowerCase() : entry.value.trim(),
  };
}

function sameBlacklistEntry(a: BlacklistEntry, b: BlacklistEntry): boolean {
  return a.kind === b.kind && a.value.toLowerCase() === b.value.toLowerCase();
}

function toChallengeRecord(row: typeof riskEvents.$inferSelect): ChallengeIntentRecord {
  const meta =
    row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
      ? (row.meta as Record<string, unknown>)
      : {};
  const payload =
    meta["payload"] && typeof meta["payload"] === "object" && !Array.isArray(meta["payload"])
      ? (meta["payload"] as Record<string, unknown>)
      : {};
  const request =
    meta["request"] && typeof meta["request"] === "object"
      ? (meta["request"] as Record<string, unknown>)
      : {};
  const statusValue = meta["status"];
  const status =
    statusValue === "consumed" || statusValue === "expired" || statusValue === "locked"
      ? statusValue
      : "pending";
  const expiresRaw = meta["expiresAt"];
  return {
    challengeId: row.id,
    status,
    decision: row.decision,
    score: row.score,
    reason: row.reason,
    subjectType: row.subjectType,
    subjectId: row.subjectId,
    userId: row.userId,
    amountMinor: typeof request["amountMinor"] === "number" ? request["amountMinor"] : null,
    currency: typeof request["currency"] === "string" ? request["currency"] : null,
    payload,
    expiresAt: typeof expiresRaw === "string" ? new Date(expiresRaw) : null,
    createdAt: row.createdAt,
    resumeReferenceId:
      typeof meta["resumeReferenceId"] === "string" ? meta["resumeReferenceId"] : null,
  } as ChallengeIntentRecord & { resumeReferenceId?: string | null };
}

async function refreshChallengeExpiry(
  database: Database,
  row: typeof riskEvents.$inferSelect,
  now: () => Date,
): Promise<typeof row> {
  const record = toChallengeRecord(row);
  if (
    record.status !== "pending" ||
    !record.expiresAt ||
    record.expiresAt.getTime() > now().getTime()
  ) {
    return row;
  }
  const meta = (row.meta ?? {}) as Record<string, unknown>;
  const [updated] = await database
    .update(riskEvents)
    .set({ meta: { ...meta, status: "expired" } })
    .where(eq(riskEvents.id, row.id))
    .returning();
  return updated ?? row;
}

async function executeChallengePayload(
  ledger: LedgerService,
  payload: Record<string, unknown>,
  actorUserId: string,
): Promise<{ resumed: boolean; referenceId: string | null }> {
  const type = payload["type"];
  if (type === "hold_release") {
    const holdId = payload["holdId"];
    if (typeof holdId !== "string" || !holdId) {
      throw new RiskError("RISK_INVALID_INPUT", "holdId is required for hold_release payloads");
    }
    await ledger.releaseHold(holdId, actorUserId);
    return { resumed: true, referenceId: holdId };
  }
  if (type === "ledger_post") {
    const kind = typeof payload["kind"] === "string" ? payload["kind"] : "risk_resume";
    const currency = typeof payload["currency"] === "string" ? payload["currency"] : "USD";
    const idempotencyKey =
      typeof payload["idempotencyKey"] === "string" ? payload["idempotencyKey"] : randomUUID();
    const entriesRaw = payload["entries"];
    if (!Array.isArray(entriesRaw) || entriesRaw.length < 2) {
      throw new RiskError("RISK_INVALID_INPUT", "ledger_post payload needs at least two entries");
    }
    const entries = entriesRaw.map((entry) => {
      const record = entry as Record<string, unknown>;
      return {
        walletId: String(record["walletId"] ?? ""),
        amountMinor: Number(record["amountMinor"] ?? 0),
        currency: String(record["currency"] ?? currency),
        kind: typeof record["kind"] === "string" ? record["kind"] : undefined,
      };
    });
    const posted = await ledger.postTransaction({
      kind,
      currency,
      entries,
      idempotencyKey,
      actorUserId,
    });
    return { resumed: true, referenceId: posted.id };
  }
  // payment / generic: the owning slice resumes its own flow (exactly-once is
  // guaranteed by the consumed flag above).
  const referenceId =
    typeof payload["referenceId"] === "string"
      ? payload["referenceId"]
      : typeof payload["subjectId"] === "string"
        ? payload["subjectId"]
        : null;
  return { resumed: false, referenceId };
}
