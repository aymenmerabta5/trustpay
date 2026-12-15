import { ORPCError } from "@orpc/server";
import { createLedgerService } from "@repo/services/ledger";
import {
  createFraudService,
  createRiskService,
  type AnalystDecisionRecord,
  type AnalystQueueItem,
  type RiskActor,
} from "@repo/services/risk";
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
  RISK_QUEUE_NOT_FOUND: "NOT_FOUND",
  RISK_CHALLENGE_EXPIRED: "CONFLICT",
  RISK_CHALLENGE_CONSUMED: "CONFLICT",
  RISK_CHALLENGE_LOCKED: "CONFLICT",
  RISK_QUEUE_CONFLICT: "CONFLICT",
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

function queueDto(item: AnalystQueueItem) {
  return {
    id: item.id,
    assessmentId: item.assessmentId,
    txnId: item.txnId,
    environment: item.environment,
    flaggedAt: item.flaggedAt.toISOString(),
    flaggedBy: item.flaggedBy,
    modelName: item.modelName,
    modelVersion: item.modelVersion,
    score: item.score,
    decision: item.decision,
    recommendedAction: item.recommendedAction,
    amountBand: item.amountBand,
    expectedLossMinor: item.expectedLossMinor,
    thresholdReview: item.thresholdReview,
    thresholdBlock: item.thresholdBlock,
    reasonCodes: item.reasonCodes,
    explanations: item.explanations,
    amountMinor: item.amountMinor,
    currency: item.currency,
    payerUserId: item.payerUserId,
    merchantId: item.merchantId,
    deviceId: item.deviceId,
    ipAddress: item.ipAddress,
    priority: item.priority,
    status: item.status,
    assignedAnalystId: item.assignedAnalystId,
    assignedAt: item.assignedAt?.toISOString() ?? null,
    slaDueAt: item.slaDueAt?.toISOString() ?? null,
    disposition: item.disposition,
    dispositionSource: item.dispositionSource,
    analystId: item.analystId,
    dispositionReasonCodes: item.dispositionReasonCodes,
    decidedAt: item.decidedAt?.toISOString() ?? null,
    finalLabel: item.finalLabel,
    notes: item.notes,
    supersededByQueueId: item.supersededByQueueId,
    updatedAt: item.updatedAt.toISOString(),
  };
}

function decisionDto(record: AnalystDecisionRecord) {
  return {
    id: record.id,
    queueId: record.queueId,
    txnId: record.txnId,
    actorType: record.actorType,
    actorId: record.actorId,
    action: record.action,
    fromStatus: record.fromStatus,
    toStatus: record.toStatus,
    dispositionBefore: record.dispositionBefore,
    dispositionAfter: record.dispositionAfter,
    reasonCodes: record.reasonCodes,
    scoreSnapshot: record.scoreSnapshot,
    notes: record.notes,
    occurredAt: record.occurredAt.toISOString(),
    requestId: record.requestId,
    prevHash: record.prevHash,
    entryHash: record.entryHash,
  };
}

export function createRiskActions<TContext extends RiskTransportContext>() {
  // One audit port (`audit_logs` writer) shared by the risk and fraud services.
  const ledger = createLedgerService();
  const service = createRiskService({ ledger });
  const fraud = createFraudService({ audit: { record: (entry) => ledger.record(entry) } });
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

    // --- C1 QR fraud detection ---

    scoreQrPayment: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        amountDzd?: number;
        amountMinor?: number;
        currency?: string;
        channel: "tpe" | "internet" | "mobile" | "p2p";
        subjectId?: string;
        environment?: "production" | "sandbox" | "benchmark";
        merchantId?: string;
        merchantSectorNaa?: string;
        merchantWilaya?: string;
        scfRevenueAccount?: string;
        payerUserId?: string;
        payerHomeWilaya?: string;
        ipWilaya?: string;
        ipAddress?: string;
        deviceId?: string;
        deviceOs?: string;
        deviceAgeDays?: number;
        failedPins1h?: number;
        eventTime?: string;
        timezoneOffsetMinutes?: number;
        qrPayload?: string;
        qrSource?: "camera" | "gallery" | "url";
        expectedMerchantName?: string;
        velocity?: {
          payerTxnCount1h?: number;
          payerAmountSum1h?: number;
          deviceTxnCount1h?: number;
          merchantTxnCount1h?: number;
        };
      }
    >) =>
      await invokeRisk(async () => {
        const actor = actorOf(context);
        assertOwnActor(actor, input.payerUserId);
        const result = await fraud.scorePayment(actor, input);
        return {
          assessmentId: result.assessmentId,
          queueId: result.queueId,
          decision: result.decision,
          action: result.action,
          modelDecision: result.modelDecision,
          ruleDecision: result.ruleDecision,
          score: result.score,
          thresholds: result.thresholds,
          amountBand: result.amountBand,
          expectedLoss: result.expectedLoss
            ? {
                action: result.expectedLoss.action,
                decision: result.expectedLoss.decision,
                amountBand: result.expectedLoss.amountBand,
                thresholds: result.expectedLoss.thresholds,
                fraudProbability: result.expectedLoss.fraudProbability,
                amountDzd: result.expectedLoss.amountDzd,
                expectedFraudLossDzd: result.expectedLoss.expectedFraudLossDzd,
                costs: { ...result.expectedLoss.costs },
                chosenCostDzd: result.expectedLoss.chosenCostDzd,
                friction: { ...result.expectedLoss.friction },
              }
            : null,
          reasonCodes: result.reasonCodes.map((reason) => ({ ...reason })),
          explanations: result.explanations,
          modelName: result.modelName,
          modelVersion: result.modelVersion,
          qrVerification: result.qrVerification,
        };
      }),

    listAnalystQueue: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        limit?: number;
        cursor?: string;
        status?: "pending" | "in_review" | "decided" | "escalated" | "expired";
        disposition?: "confirmed_fraud" | "legitimate" | "escalated";
        decision?: "approve" | "review" | "block";
        source?: "analyst" | "simulated" | "imported_external";
      }
    >) =>
      await invokeRisk(async () => {
        const page = await fraud.listQueue(requireAdminActor(context), input);
        return { items: page.items.map(queueDto), nextCursor: page.nextCursor };
      }),

    getAnalystQueueItem: async ({ context, input }: Call<TContext, { queueId: string }>) =>
      await invokeRisk(async () =>
        queueDto(await fraud.getQueueItem(requireAdminActor(context), input.queueId)),
      ),

    claimAnalystQueueItem: async ({ context, input }: Call<TContext, { queueId: string }>) =>
      await invokeRisk(async () =>
        queueDto(await fraud.claimQueueItem(requireAdminActor(context), input)),
      ),

    assignAnalystQueueItem: async ({
      context,
      input,
    }: Call<TContext, { queueId: string; analystId: string }>) =>
      await invokeRisk(async () =>
        queueDto(await fraud.assignQueueItem(requireAdminActor(context), input)),
      ),

    releaseAnalystQueueItem: async ({ context, input }: Call<TContext, { queueId: string }>) =>
      await invokeRisk(async () =>
        queueDto(await fraud.releaseQueueItem(requireAdminActor(context), input)),
      ),

    setAnalystDisposition: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        queueId: string;
        disposition: "confirmed_fraud" | "legitimate" | "escalated";
        reasonCodes?: string[];
        notes?: string;
        simulated?: boolean;
      }
    >) =>
      await invokeRisk(async () =>
        queueDto(await fraud.setDisposition(requireAdminActor(context), input)),
      ),

    escalateAnalystQueueItem: async ({
      context,
      input,
    }: Call<TContext, { queueId: string; reasonCodes?: string[]; notes?: string }>) =>
      await invokeRisk(async () =>
        queueDto(await fraud.escalateQueueItem(requireAdminActor(context), input)),
      ),

    reopenAnalystQueueItem: async ({
      context,
      input,
    }: Call<TContext, { queueId: string; notes?: string }>) =>
      await invokeRisk(async () =>
        queueDto(await fraud.reopenQueueItem(requireAdminActor(context), input)),
      ),

    overrideAnalystDisposition: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        queueId: string;
        disposition: "confirmed_fraud" | "legitimate" | "escalated";
        reasonCodes?: string[];
        notes?: string;
      }
    >) =>
      await invokeRisk(async () =>
        queueDto(await fraud.overrideDisposition(requireAdminActor(context), input)),
      ),

    expireAnalystQueueItem: async ({ context, input }: Call<TContext, { queueId: string }>) =>
      await invokeRisk(async () =>
        queueDto(await fraud.expireQueueItem(requireAdminActor(context), input)),
      ),

    listAnalystDecisions: async ({
      context,
      input,
    }: Call<TContext, { queueId?: string; txnId?: string; limit?: number; cursor?: string }>) =>
      await invokeRisk(async () => {
        const page = await fraud.listDecisionLog(requireAdminActor(context), input);
        return { items: page.items.map(decisionDto), nextCursor: page.nextCursor };
      }),

    getFraudMetrics: async ({ context, input }: Call<TContext, { days?: number }>) =>
      await invokeRisk(async () => fraud.getMetrics(requireAdminActor(context), input)),
  };
}
