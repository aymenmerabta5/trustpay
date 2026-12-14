import { ORPCError } from "@orpc/server";
import { createRiskService, type RiskActor } from "@repo/services/risk";
import { createServiceORPCError } from "../utils/service-error";
import type { RiskTransportContext } from "./context";

const riskErrorCodeMap = {
  RISK_UNAUTHENTICATED: "UNAUTHORIZED",
  RISK_FORBIDDEN: "FORBIDDEN",
  RISK_BLOCKED: "FORBIDDEN",
  RISK_INVALID_INPUT: "BAD_REQUEST",
  RISK_OTP_INVALID: "BAD_REQUEST",
  RISK_RULE_NOT_FOUND: "NOT_FOUND",
  RISK_EVENT_NOT_FOUND: "NOT_FOUND",
  RISK_CHALLENGE_NOT_FOUND: "NOT_FOUND",
  RISK_ACCOUNT_NOT_FOUND: "NOT_FOUND",
  RISK_CHALLENGE_EXPIRED: "CONFLICT",
  RISK_CHALLENGE_CONSUMED: "CONFLICT",
  RISK_CHALLENGE_LOCKED: "CONFLICT",
  RISK_CONFLICT: "CONFLICT",
  RISK_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
  LEDGER_HOLD_NOT_ACTIVE: "CONFLICT",
  LEDGER_HOLD_NOT_FOUND: "NOT_FOUND",
  LEDGER_WALLET_NOT_FOUND: "NOT_FOUND",
  LEDGER_INSUFFICIENT_FUNDS: "CONFLICT",
  LEDGER_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeRisk<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: riskErrorCodeMap,
      fallbackMessage: "The risk operation failed",
    });
  }
}

function actorOf<TContext extends RiskTransportContext>(context: TContext): RiskActor {
  const actor = context.riskActor ?? context.paymentsActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  return actor;
}

function requireAdminActor<TContext extends RiskTransportContext>(context: TContext): RiskActor {
  const actor = actorOf(context);
  if (actor.role !== "admin" && actor.role !== "superAdmin") {
    throw new ORPCError("FORBIDDEN", { message: "Administrator role is required" });
  }
  return actor;
}

function assertOwnActor(actor: RiskActor, requestedUserId: string | undefined): void {
  if (!requestedUserId || requestedUserId === actor.userId) return;
  if (actor.role !== "admin" && actor.role !== "superAdmin") {
    throw new ORPCError("FORBIDDEN", { message: "Users can only act for themselves" });
  }
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

function ruleDto(rule: {
  id: string;
  code: string;
  name: string;
  description: string | null;
  scope: string;
  condition: Record<string, unknown>;
  ruleType: string;
  action: string;
  scoreContribution: number;
  enabled: boolean;
  priority: number;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: rule.id,
    code: rule.code,
    name: rule.name,
    description: rule.description,
    scope: rule.scope,
    condition: rule.condition,
    ruleType: rule.ruleType,
    action: rule.action,
    scoreContribution: rule.scoreContribution,
    enabled: rule.enabled,
    priority: rule.priority,
    createdAt: rule.createdAt.toISOString(),
    updatedAt: rule.updatedAt.toISOString(),
  };
}

function eventDto(event: {
  id: string;
  subjectType: string;
  subjectId: string | null;
  userId: string | null;
  ruleId: string | null;
  decision: string;
  score: number;
  ruleHits: readonly { ruleCode: string; scoreContribution: number; decision?: string }[];
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  meta: Record<string, unknown>;
  createdAt: Date;
}) {
  return {
    id: event.id,
    subjectType: event.subjectType,
    subjectId: event.subjectId,
    userId: event.userId,
    ruleId: event.ruleId,
    decision: event.decision,
    score: event.score,
    ruleHits: event.ruleHits.map((hit) => ({
      ruleCode: hit.ruleCode,
      scoreContribution: hit.scoreContribution,
      decision: hit.decision ?? null,
    })),
    reason: event.reason,
    ipAddress: event.ipAddress,
    userAgent: event.userAgent,
    meta: event.meta,
    createdAt: event.createdAt.toISOString(),
  };
}

export function createRiskActions<TContext extends RiskTransportContext>() {
  const service = createRiskService();
  return {
    evaluateRisk: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        action: string;
        actorUserId?: string;
        counterpartyUserId?: string;
        currency: string;
        amountMinor: number;
        ipAddress?: string;
        userAgent?: string;
        meta?: Readonly<Record<string, string | number | boolean | null>>;
        walletId?: string;
        subjectId?: string;
      }
    >) =>
      await invokeRisk(async () => {
        const actor = actorOf(context);
        assertOwnActor(actor, input.actorUserId);
        const result = await service.evaluateWithEvent({
          action: input.action,
          actorUserId: input.actorUserId ?? actor.userId,
          counterpartyUserId: input.counterpartyUserId ?? null,
          currency: input.currency,
          amountMinor: input.amountMinor,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          meta: input.meta ?? {},
          walletId: input.walletId ?? null,
          subjectId: input.subjectId ?? null,
        });
        return {
          decision: result.decision,
          score: result.score,
          ruleHits: result.ruleHits.map((hit) => ({
            ruleCode: hit.ruleCode,
            scoreContribution: hit.scoreContribution,
            decision: hit.decision ?? null,
          })),
          reason: result.reason,
        };
      }),

    listRules: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        scope?: string;
        enabledOnly?: boolean;
      }
    >) =>
      await invokeRisk(async () => {
        requireAdminActor(context);
        const page = await service.listRules(actorOf(context), input);
        return { items: page.items.map(ruleDto), nextCursor: page.nextCursor };
      }),

    createRule: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        code: string;
        name: string;
        description?: string;
        scope: string;
        condition?: Record<string, unknown>;
        action: "allow" | "challenge" | "hold" | "block";
        scoreContribution?: number;
        priority?: number;
      }
    >) =>
      await invokeRisk(async () =>
        ruleDto(await service.createRule(requireAdminActor(context), input)),
      ),

    updateRule: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        ruleId: string;
        name?: string;
        description?: string;
        action?: "allow" | "challenge" | "hold" | "block";
        scoreContribution?: number;
        enabled?: boolean;
        priority?: number;
        scope?: string;
        condition?: Record<string, unknown>;
      }
    >) =>
      await invokeRisk(async () =>
        ruleDto(await service.updateRule(requireAdminActor(context), input)),
      ),

    deleteRule: async ({ context, input }: Call<TContext, { ruleId: string }>) =>
      await invokeRisk(async () => service.deleteRule(requireAdminActor(context), input.ruleId)),

    listRiskEvents: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        userId?: string;
        decision?: "allow" | "challenge" | "hold" | "block";
      }
    >) =>
      await invokeRisk(async () => {
        const page = await service.listRiskEvents(actorOf(context), input);
        return { items: page.items.map(eventDto), nextCursor: page.nextCursor };
      }),

    listFraudQueue: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        decision?: "allow" | "challenge" | "hold" | "block";
      }
    >) =>
      await invokeRisk(async () => {
        const page = await service.listFraudQueue(requireAdminActor(context), input);
        return { items: page.items.map(eventDto), nextCursor: page.nextCursor };
      }),

    reviewRiskEvent: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        eventId: string;
        decision: "allow" | "block" | "dismiss";
        note?: string;
      }
    >) =>
      await invokeRisk(async () =>
        eventDto(await service.reviewRiskEvent(requireAdminActor(context), input)),
      ),

    getAnalytics: async ({ context, input }: Call<TContext, { days?: number }>) =>
      await invokeRisk(async () => {
        const analytics = await service.getAnalytics(requireAdminActor(context), input);
        return {
          days: analytics.days,
          totals: analytics.totals,
          series: analytics.series,
          topRules: analytics.topRules,
          recent: analytics.recent.map(eventDto),
        };
      }),

    createChallenge: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        action: string;
        actorUserId?: string;
        counterpartyUserId?: string;
        currency: string;
        amountMinor: number;
        ipAddress?: string;
        userAgent?: string;
        meta?: Readonly<Record<string, string | number | boolean | null>>;
        walletId?: string;
        subjectId?: string;
        payload: Record<string, unknown>;
        ttlMinutes?: number;
        idempotencyKey?: string;
      }
    >) =>
      await invokeRisk(async () => {
        const actor = actorOf(context);
        assertOwnActor(actor, input.actorUserId);
        const request = {
          action: input.action,
          actorUserId: input.actorUserId ?? actor.userId,
          counterpartyUserId: input.counterpartyUserId ?? null,
          currency: input.currency,
          amountMinor: input.amountMinor,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          meta: input.meta ?? {},
          walletId: input.walletId ?? null,
          subjectId: input.subjectId ?? null,
        };
        const evaluation = await service.evaluateWithEvent(request);
        if (evaluation.decision === "block") {
          throw new ORPCError("FORBIDDEN", {
            message: "The operation was blocked by risk policy",
            data: { code: "RISK_BLOCKED" },
          });
        }
        const challenge = await service.createChallengeIntent(actor, {
          request,
          payload: input.payload,
          ttlMinutes: input.ttlMinutes,
          idempotencyKey: input.idempotencyKey,
          evaluation,
        });
        return {
          challengeId: challenge.challengeId,
          status: challenge.status,
          decision: challenge.decision,
          expiresAt: challenge.expiresAt?.toISOString() ?? null,
          otpCode: challenge.otpCode,
        };
      }),

    getChallenge: async ({ context, input }: Call<TContext, { challengeId: string }>) =>
      await invokeRisk(async () => {
        const challenge = await service.getChallengeIntent(actorOf(context), input.challengeId);
        return {
          challengeId: challenge.challengeId,
          status: challenge.status,
          decision: challenge.decision,
          score: challenge.score,
          reason: challenge.reason,
          subjectType: challenge.subjectType,
          subjectId: challenge.subjectId,
          userId: challenge.userId,
          amountMinor: challenge.amountMinor,
          currency: challenge.currency,
          payload: challenge.payload,
          expiresAt: challenge.expiresAt?.toISOString() ?? null,
          createdAt: challenge.createdAt.toISOString(),
        };
      }),

    verifyChallenge: async ({
      context,
      input,
    }: Call<TContext, { challengeId: string; code: string }>) =>
      await invokeRisk(async () =>
        service.verifyChallenge(actorOf(context), {
          challengeId: input.challengeId,
          code: input.code,
        }),
      ),

    listBlacklist: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeRisk(async () => {
        const entries = await service.listBlacklist(requireAdminActor(context));
        return { items: entries, nextCursor: null };
      }),

    addBlacklistEntry: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        kind: "user" | "email" | "device" | "ip";
        value: string;
      }
    >) =>
      await invokeRisk(async () => service.addBlacklistEntry(requireAdminActor(context), input)),

    removeBlacklistEntry: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        kind: "user" | "email" | "device" | "ip";
        value: string;
      }
    >) =>
      await invokeRisk(async () => service.removeBlacklistEntry(requireAdminActor(context), input)),

    setAccountLocked: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        userId: string;
        locked: boolean;
        reason?: string;
      }
    >) => await invokeRisk(async () => service.setAccountLocked(requireAdminActor(context), input)),
  };
}
