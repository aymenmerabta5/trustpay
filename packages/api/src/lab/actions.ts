import { createLabServiceForRequest } from "@repo/services/application";
import type { LabActor, TierShowcaseRecord } from "@repo/services/lab";
import { createServiceORPCError, throwCodedORPCError } from "../utils/service-error";
import type { LabTransportContext } from "./context";

const labErrorCodeMap = {
  LAB_UNAUTHENTICATED: "UNAUTHORIZED",
  LAB_FORBIDDEN: "FORBIDDEN",
  LAB_INVALID_INPUT: "BAD_REQUEST",
  LAB_SCENARIO_NOT_FOUND: "NOT_FOUND",
  LAB_RUN_NOT_FOUND: "NOT_FOUND",
  LAB_NOT_LAB_USER: "BAD_REQUEST",
  LAB_WALLET_NOT_FOUND: "NOT_FOUND",
  LAB_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeLab<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: labErrorCodeMap,
      fallbackMessage: "The lab operation failed",
      fallbackCode: "INTERNAL_SERVER_ERROR",
    });
  }
}

function requireLabActor(context: LabTransportContext): LabActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    // Keep the application code the client maps to its "unauthorized"
    // message instead of a bare transport UNAUTHORIZED.
    throwCodedORPCError("UNAUTHORIZED", "LAB_UNAUTHENTICATED", {
      message: "Authentication is required",
    });
  }
  return { userId: actor.userId, role: actor.role ?? null };
}

function iso(date: Date | null): string | null {
  return date ? date.toISOString() : null;
}

interface LabRunLike {
  id: string;
  scenario: string;
  status: string;
  targetUserId: string | null;
  outcome: Record<string, string | number | boolean | null> | null;
  defenseSummary: Record<string, string | number | boolean | null> | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

function runDto(run: LabRunLike) {
  return {
    id: run.id,
    scenario: run.scenario,
    status: run.status,
    targetUserId: run.targetUserId,
    outcome: run.outcome,
    defenseSummary: run.defenseSummary,
    startedAt: iso(run.startedAt),
    completedAt: iso(run.completedAt),
    createdAt: run.createdAt.toISOString(),
  };
}

function tierShowcaseDto(record: TierShowcaseRecord) {
  return {
    id: record.id,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
    result: record.result,
  };
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createLabActions<TContext extends LabTransportContext>() {
  return {
    listScenarios: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const result = await service.listScenarios(actor);
        return {
          items: result.items.map((scenario) => ({
            code: scenario.code,
            label: scenario.label,
            description: scenario.description,
            expectedDefense: scenario.expectedDefense,
          })),
        };
      }),

    resetLab: async ({ context, input }: Call<TContext, { scenario?: string }>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const resetInput = input.scenario ? { scenario: input.scenario as never } : {};
        return await service.resetSandbox(actor, resetInput);
      }),

    runScenario: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        scenario: string;
        targetUserId?: string;
        defenseEnabled?: boolean;
        config?: Record<string, string | number | boolean | null>;
      }
    >) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const run = await service.runScenario(actor, {
          scenario: input.scenario as never,
          ...(input.targetUserId ? { targetUserId: input.targetUserId } : {}),
          ...(input.defenseEnabled !== undefined ? { defenseEnabled: input.defenseEnabled } : {}),
          ...(input.config ? { config: input.config } : {}),
        });
        return runDto(run);
      }),

    runQrAdversarial: async ({ context, input }: Call<TContext, { defenseEnabled?: boolean }>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const run = await service.runQrAdversarial(actor, input);
        return runDto(run);
      }),

    listRuns: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string; scenario?: string; status?: string }>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const page = await service.listRuns(actor, {
          ...(input.scenario ? { scenario: input.scenario as never } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return {
          items: page.items.map((run) => ({
            id: run.id,
            scenario: run.scenario,
            status: run.status,
            targetUserId: run.targetUserId,
            outcome: run.outcome,
            defenseSummary: run.defenseSummary,
            startedAt: iso(run.startedAt),
            completedAt: iso(run.completedAt),
            createdAt: run.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      }),

    getRun: async ({ context, input }: Call<TContext, { runId: string }>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const run = await service.getRun(actor, { runId: input.runId });
        return {
          id: run.id,
          scenario: run.scenario,
          status: run.status,
          targetUserId: run.targetUserId,
          outcome: run.outcome,
          defenseSummary: run.defenseSummary,
          startedAt: iso(run.startedAt),
          completedAt: iso(run.completedAt),
          createdAt: run.createdAt.toISOString(),
        };
      }),

    listRunEvents: async ({
      context,
      input,
    }: Call<TContext, { runId: string; limit?: number; cursor?: string }>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const page = await service.listRunEvents(actor, {
          runId: input.runId,
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        return {
          items: page.items.map((event) => ({
            id: event.id,
            labRunId: event.labRunId,
            kind: event.kind,
            actorUserId: event.actorUserId,
            message: event.message,
            meta: event.meta,
            createdAt: event.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      }),

    getDefenses: async ({ context, input }: Call<TContext, { scenario?: string }>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const defensesInput = input.scenario ? { scenario: input.scenario as never } : {};
        const result = await service.getDefenses(actor, defensesInput);
        return { items: result.items };
      }),

    updateDefenses: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        scenario: string;
        defenseEnabled?: boolean;
        challengeThreshold?: number | null;
        holdThreshold?: number | null;
        config?: Record<string, string | number | boolean | null>;
      }
    >) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        return await service.updateDefenses(actor, {
          scenario: input.scenario as never,
          ...(input.defenseEnabled !== undefined ? { defenseEnabled: input.defenseEnabled } : {}),
          ...(input.challengeThreshold !== undefined
            ? { challengeThreshold: input.challengeThreshold }
            : {}),
          ...(input.holdThreshold !== undefined ? { holdThreshold: input.holdThreshold } : {}),
          ...(input.config ? { config: input.config } : {}),
        });
      }),

    runTierShowcase: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const record = await service.runTierShowcase(actor);
        return tierShowcaseDto(record);
      }),

    getLatestTierShowcase: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeLab(async () => {
        const actor = requireLabActor(context);
        const service = createLabServiceForRequest();
        const record = await service.getLatestTierShowcase(actor);
        return { showcase: record ? tierShowcaseDto(record) : null };
      }),
  };
}
