import { ORPCError } from "@orpc/server";
import { createInsightsService, type InsightsActor } from "@repo/services/insights";
import { createServiceORPCError } from "../utils/service-error";
import type { AdminTransportContext } from "./context";

const insightsErrorCodeMap = {
  INSIGHTS_UNAUTHENTICATED: "UNAUTHORIZED",
  INSIGHTS_FORBIDDEN: "FORBIDDEN",
  INSIGHTS_INVALID_INPUT: "BAD_REQUEST",
  INSIGHTS_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

async function invokeInsights<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: insightsErrorCodeMap,
      fallbackMessage: "The admin metrics could not be read",
    });
  }
}

function actorOf<TContext extends AdminTransportContext>(context: TContext): InsightsActor {
  const actor = context.paymentsActor ?? context.riskActor ?? null;
  if (!actor?.userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  if (actor.role !== "admin" && actor.role !== "superAdmin") {
    throw new ORPCError("FORBIDDEN", { message: "Administrator role is required" });
  }
  return actor;
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createPaymentsAdminActions<TContext extends AdminTransportContext>() {
  const insights = createInsightsService();

  return {
    getMetrics: async ({
      context,
      input,
    }: Call<TContext, { from?: string; to?: string; currency?: string }>) =>
      await invokeInsights(async () =>
        insights.getMetrics(actorOf(context), {
          currency: input.currency,
          from: input.from ? new Date(input.from) : undefined,
          to: input.to ? new Date(input.to) : undefined,
        }),
      ),

    getOverview: async ({ context, input }: Call<TContext, { days?: number; currency?: string }>) =>
      await invokeInsights(async () => {
        const overview = await insights.getOverview(actorOf(context), input);
        return {
          ...overview,
          recentRiskEvents: overview.recentRiskEvents.map((event) => ({
            ...event,
            createdAt: event.createdAt.toISOString(),
          })),
          recentAudit: overview.recentAudit.map((entry) => ({
            ...entry,
            createdAt: entry.createdAt.toISOString(),
          })),
          generatedAt: overview.generatedAt.toISOString(),
        };
      }),

    listAuditLogs: async () => notImplemented(),
    freezeWallet: async () => notImplemented(),
    unfreezeWallet: async () => notImplemented(),
    listUsersRisk: async () => notImplemented(),
  };
}
