import { ORPCError } from "@orpc/server";
import { createLedgerService } from "@repo/services/ledger";
import {
  createFraudModelRegistryService,
  createFraudMonitoringService,
  createFraudService,
  createRiskService,
  redactForRole,
  type AnalystDecisionRecord,
  type AnalystQueueItem,
  type RiskActor,
} from "@repo/services/risk";
import { hasSafetyPermission, type SafetyPermission } from "@repo/services/safety";
import { createServiceORPCError } from "../utils/service-error";
import { rateLimitGenerous, rateLimitStandard, rateLimitStrict } from "../middleware/rate-limit";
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

/** Optional user/session fields carried by the richer API context. */
interface RiskUserContext {
  user?: { role?: string | null } | null;
}

/**
 * Least-privilege gate for the analyst-queue procedures: the same TrustPay
 * safety matrix the safety service uses (analyst decides, auditor reads,
 * supervisor assigns/overrides). The fraud service re-checks the permission.
 */
function requirePermissionActor<TContext extends RiskTransportContext>(
  context: TContext,
  permission: SafetyPermission,
): RiskActor {
  const actor = actorOf(context);
  const role = (context as TContext & RiskUserContext).user?.role ?? actor.role;
  if (!hasSafetyPermission(role, permission)) {
    throw new ORPCError("FORBIDDEN", {
      message: `The ${permission} permission is required`,
    });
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
  owner?: string;
  version?: number;
  status?: string;
  expiresAt?: Date | null;
  shadowUntil?: Date | null;
  testRef?: string | null;
  backtest?: Record<string, unknown> | null;
  killedAt?: Date | null;
  killReason?: string | null;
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
    owner: rule.owner,
    version: rule.version,
    status: rule.status,
    expiresAt: rule.expiresAt?.toISOString() ?? null,
    shadowUntil: rule.shadowUntil?.toISOString() ?? null,
    testRef: rule.testRef,
    backtest: rule.backtest,
    killedAt: rule.killedAt?.toISOString() ?? null,
    killReason: rule.killReason,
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

/**
 * Payer/merchant/device/IP identifiers never leave the API raw. The analyst
 * console is an admin surface, so it gets the `supervisor` projection of the
 * redaction matrix (one-way hashes); null stays null instead of becoming the
 * hash of an empty string.
 */
function redactedQueueIdentifiers(item: AnalystQueueItem) {
  const raw = {
    payerUserId: item.payerUserId,
    merchantId: item.merchantId,
    deviceId: item.deviceId,
    ipAddress: item.ipAddress,
  };
  const fields = (Object.keys(raw) as (keyof typeof raw)[]).filter((field) => raw[field] !== null);
  const projected = redactForRole(raw, "supervisor", fields);
  return {
    payerUserId: projected.payerUserId ?? null,
    merchantId: projected.merchantId ?? null,
    deviceId: projected.deviceId ?? null,
    ipAddress: projected.ipAddress ?? null,
  };
}

function queueDto(item: AnalystQueueItem) {
  const identifiers = redactedQueueIdentifiers(item);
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
    payerUserId: identifiers.payerUserId,
    merchantId: identifiers.merchantId,
    deviceId: identifiers.deviceId,
    ipAddress: identifiers.ipAddress,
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

function driftSnapshotDto(row: {
  id: string;
  capturedAt: Date;
  windowStart: Date;
  windowEnd: Date;
  windowMinutes: number;
  modelVersion: string | null;
  assessmentCount: number;
  featureReports: {
    feature: string;
    psi: number;
    ks: number;
    status: string;
    expectedCount: number;
    actualCount: number;
  }[];
  scorePsi: number;
  scoreKs: number;
  calibrationEce: number;
  calibrationBrier: number;
  reviewRate: number;
  reviewRateBaseline: number;
  reviewRateDrift: number;
  status: string;
  createdAt: Date;
}) {
  return {
    ...row,
    capturedAt: row.capturedAt.toISOString(),
    windowStart: row.windowStart.toISOString(),
    windowEnd: row.windowEnd.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function driftAlertDto(row: {
  id: string;
  snapshotId: string;
  metric: string;
  level: string;
  value: number;
  threshold: number;
  message: string;
  dispatchedAt: Date;
  acknowledgedAt: Date | null;
  acknowledgedBy: string | null;
}) {
  return {
    ...row,
    level: row.level === "alert" ? ("alert" as const) : ("watch" as const),
    dispatchedAt: row.dispatchedAt.toISOString(),
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
  };
}

function failsafeEventDto(row: {
  id: string;
  actorUserId: string | null;
  action: string;
  currency: string | null;
  amountMinor: number;
  mode: string;
  reason: string;
  decision: string;
  breakerState: string | null;
  latencyMs: number;
  p99Ms: number | null;
  timedOut: boolean;
  createdAt: Date;
}) {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

function fraudModelDto(row: {
  id: string;
  modelName: string;
  modelVersion: string;
  artifactHash: string;
  thresholds: Record<string, number>;
  trainedAt: Date | null;
  activatedAt: Date | null;
  retiredAt: Date | null;
  status: string;
  promotedFrom: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}) {
  return {
    ...row,
    trainedAt: row.trainedAt?.toISOString() ?? null,
    activatedAt: row.activatedAt?.toISOString() ?? null,
    retiredAt: row.retiredAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function decisionAuditDto(row: {
  id: string;
  assessmentId: string;
  subjectId: string | null;
  actorUserId: string | null;
  decision: string;
  action: string | null;
  championModelVersion: string;
  challengerModelVersion: string | null;
  thresholdVersion: string;
  ruleSetVersion: string;
  featureVectorHash: string;
  aggregateHash: string | null;
  score: number;
  expectedLossMinor: number | null;
  expectedFraudLossMinor: number | null;
  decisionAt: Date;
  inputHash: string;
  prevHash: string | null;
  entryHash: string;
  createdAt: Date;
}) {
  return {
    ...row,
    decisionAt: row.decisionAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export function createRiskActions<TContext extends RiskTransportContext>() {
  // One audit port (`audit_logs` writer) shared by the risk and fraud services.
  const ledger = createLedgerService();
  const service = createRiskService({ ledger });
  const fraud = createFraudService({ audit: { record: (entry) => ledger.record(entry) } });
  const monitoring = createFraudMonitoringService();
  const registry = createFraudModelRegistryService({
    audit: { record: (entry) => ledger.record(entry) },
  });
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
        await rateLimitStandard(`risk:evaluate:${actor.userId}`);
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
          degraded: result.degraded,
          mode: result.mode,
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
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:rule:create:${actor.userId}`);
        return ruleDto(await service.createRule(actor, input));
      }),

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
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:rule:update:${actor.userId}`);
        return ruleDto(await service.updateRule(actor, input));
      }),

    deleteRule: async ({ context, input }: Call<TContext, { ruleId: string }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:rule:delete:${actor.userId}`);
        return await service.deleteRule(actor, input.ruleId);
      }),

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
          challengeOutcomes: analytics.challengeOutcomes,
          topReasons: analytics.topReasons,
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
        await rateLimitStrict(`risk:qr-score:${actor.userId}`);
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
          challengeIntent: result.challengeIntent,
          qrVerification: result.qrVerification,
        };
      }),

    getFraudAssessment: async ({ context, input }: Call<TContext, { assessmentId: string }>) =>
      await invokeRisk(async () => {
        const row = await fraud.getAssessment(requireAdminActor(context), input.assessmentId);
        return {
          ...row,
          eventTime: row.eventTime?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          challengeIntent: (row.challengeIntent ?? null) as Record<string, unknown> | null,
          windowDefinition: (row.windowDefinition ?? null) as Record<string, unknown> | null,
          aggregateSnapshot: (row.aggregateSnapshot ?? null) as Record<string, unknown> | null,
          policySnapshot: (row.policySnapshot ?? null) as Record<string, unknown> | null,
          reasonCodes: row.reasonCodes.map(
            (
              reason,
            ): {
              code: string;
              label: string;
              detail: string;
              source: "model" | "rule" | "signal";
            } => ({
              code: reason.code,
              label: reason.label,
              detail: reason.detail,
              source:
                reason.source === "model" || reason.source === "rule" ? reason.source : "signal",
            }),
          ),
        };
      }),

    getFraudPolicyConfig: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeRisk(async () => {
        const config = await fraud.getPolicyConfig(requireAdminActor(context));
        return {
          ...config,
          effective: { ...config.effective },
          defaults: { ...config.defaults },
          overrides: { ...config.overrides },
          updatedAt: config.updatedAt?.toISOString() ?? null,
        };
      }),

    updateFraudPolicyConfig: async ({
      context,
      input,
    }: Call<TContext, { costMatrix?: Record<string, number> | null; notes?: string | null }>) =>
      await invokeRisk(async () => {
        const config = await fraud.updatePolicyConfig(requireAdminActor(context), input);
        return {
          ...config,
          effective: { ...config.effective },
          defaults: { ...config.defaults },
          overrides: { ...config.overrides },
          updatedAt: config.updatedAt?.toISOString() ?? null,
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
        const page = await fraud.listQueue(requirePermissionActor(context, "queue:read"), input);
        return { items: page.items.map(queueDto), nextCursor: page.nextCursor };
      }),

    getAnalystQueueItem: async ({ context, input }: Call<TContext, { queueId: string }>) =>
      await invokeRisk(async () =>
        queueDto(
          await fraud.getQueueItem(requirePermissionActor(context, "queue:read"), input.queueId),
        ),
      ),

    claimAnalystQueueItem: async ({ context, input }: Call<TContext, { queueId: string }>) =>
      await invokeRisk(async () =>
        queueDto(
          await fraud.claimQueueItem(requirePermissionActor(context, "queue:decide"), input),
        ),
      ),

    assignAnalystQueueItem: async ({
      context,
      input,
    }: Call<TContext, { queueId: string; analystId: string }>) =>
      await invokeRisk(async () =>
        queueDto(
          await fraud.assignQueueItem(requirePermissionActor(context, "queue:assign"), input),
        ),
      ),

    releaseAnalystQueueItem: async ({ context, input }: Call<TContext, { queueId: string }>) =>
      await invokeRisk(async () =>
        queueDto(
          await fraud.releaseQueueItem(requirePermissionActor(context, "queue:decide"), input),
        ),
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
        queueDto(
          await fraud.setDisposition(requirePermissionActor(context, "queue:decide"), input),
        ),
      ),

    escalateAnalystQueueItem: async ({
      context,
      input,
    }: Call<TContext, { queueId: string; reasonCodes?: string[]; notes?: string }>) =>
      await invokeRisk(async () =>
        queueDto(
          await fraud.escalateQueueItem(requirePermissionActor(context, "queue:decide"), input),
        ),
      ),

    reopenAnalystQueueItem: async ({
      context,
      input,
    }: Call<TContext, { queueId: string; notes?: string }>) =>
      await invokeRisk(async () =>
        queueDto(
          await fraud.reopenQueueItem(requirePermissionActor(context, "queue:decide"), input),
        ),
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
        queueDto(
          await fraud.overrideDisposition(requirePermissionActor(context, "queue:override"), input),
        ),
      ),

    expireAnalystQueueItem: async ({ context, input }: Call<TContext, { queueId: string }>) =>
      await invokeRisk(async () =>
        queueDto(
          await fraud.expireQueueItem(requirePermissionActor(context, "queue:override"), input),
        ),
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

    // --- Monitoring, champion/challenger, provenance, rule governance ---

    getRiskMonitoringOverview: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitGenerous(`risk:monitoring:overview:${actor.userId}`);
        const overview = await monitoring.getOverview(actor);
        return {
          latest: overview.latest ? driftSnapshotDto(overview.latest) : null,
          openAlerts: overview.openAlerts.map(driftAlertDto),
          recentFailsafe: overview.recentFailsafe.map(failsafeEventDto),
        };
      }),

    runDriftSnapshot: async ({ context, input }: Call<TContext, { windowMinutes?: number }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:monitoring:run:${actor.userId}`);
        const result = await monitoring.captureDriftSnapshot(actor, input);
        return {
          snapshot: driftSnapshotDto(result.snapshot),
          alerts: result.alerts.map(driftAlertDto),
          notification: result.notification,
        };
      }),

    listDriftSnapshots: async ({ context, input }: Call<TContext, { limit?: number }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitGenerous(`risk:monitoring:read:${actor.userId}`);
        return (await monitoring.listSnapshots(actor, input)).map(driftSnapshotDto);
      }),

    listDriftAlerts: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; openOnly?: boolean }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitGenerous(`risk:monitoring:read:${actor.userId}`);
        return (await monitoring.listAlerts(actor, input)).map(driftAlertDto);
      }),

    acknowledgeDriftAlert: async ({ context, input }: Call<TContext, { alertId: string }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:monitoring:ack:${actor.userId}`);
        return driftAlertDto(await monitoring.acknowledgeAlert(actor, input.alertId));
      }),

    listFraudModels: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitGenerous(`risk:model:read:${actor.userId}`);
        return (await registry.listModels(actor)).map(fraudModelDto);
      }),

    registerFraudModel: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        modelName: string;
        modelVersion: string;
        artifactHash: string;
        thresholds: Record<string, number>;
        trainedAt?: string;
        metadata?: Record<string, unknown>;
      }
    >) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:model:register:${actor.userId}`);
        return fraudModelDto(await registry.registerModel(actor, input));
      }),

    startModelShadow: async ({
      context,
      input,
    }: Call<TContext, { modelId: string; sampleRate?: number }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:model:shadow:${actor.userId}`);
        return fraudModelDto(await registry.startShadow(actor, input));
      }),

    activateFraudModel: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        modelId: string;
        metric?: "pr_auc" | "precision" | "recall";
        minDelta?: number;
        force?: boolean;
      }
    >) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:model:activate:${actor.userId}`);
        return fraudModelDto(await registry.activateModel(actor, input));
      }),

    retireFraudModel: async ({ context, input }: Call<TContext, { modelId: string }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:model:retire:${actor.userId}`);
        return fraudModelDto(await registry.retireModel(actor, input.modelId));
      }),

    rollbackFraudModel: async ({ context, input }: Call<TContext, { toModelId?: string }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:model:rollback:${actor.userId}`);
        return fraudModelDto(await registry.rollbackModel(actor, input));
      }),

    evaluateChallenger: async ({
      context,
      input,
    }: Call<
      TContext,
      { modelId: string; metric?: "pr_auc" | "precision" | "recall"; minDelta?: number }
    >) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitGenerous(`risk:model:evaluate:${actor.userId}`);
        return await registry.promotionReport(actor, {
          challengerId: input.modelId,
          ...(input.metric ? { metric: input.metric } : {}),
          ...(input.minDelta !== undefined ? { minDelta: input.minDelta } : {}),
        });
      }),

    listDecisionAudit: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitGenerous(`risk:audit:read:${actor.userId}`);
        const page = await fraud.listDecisionAudit(actor, input);
        return { items: page.items.map(decisionAuditDto), nextCursor: page.nextCursor };
      }),

    verifyRiskAuditChains: async ({
      context,
      input,
    }: Call<TContext, { maxEntries?: number; batchSize?: number }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitGenerous(`risk:audit:verify:${actor.userId}`);
        return await fraud.verifyAuditChains(actor, input);
      }),

    setRuleKillSwitch: async ({
      context,
      input,
    }: Call<TContext, { ruleId: string; killed: boolean; reason?: string }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:rule:kill:${actor.userId}`);
        return ruleDto(await service.setRuleKillSwitch(actor, input));
      }),

    promoteRule: async ({
      context,
      input,
    }: Call<TContext, { ruleId: string; testRef?: string; backtest?: Record<string, unknown> }>) =>
      await invokeRisk(async () => {
        const actor = requireAdminActor(context);
        await rateLimitStandard(`risk:rule:promote:${actor.userId}`);
        return ruleDto(await service.promoteRule(actor, input));
      }),
  };
}
