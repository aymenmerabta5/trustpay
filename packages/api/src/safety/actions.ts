import { ORPCError } from "@orpc/server";
import {
  createSafetyService,
  hasSafetyPermission,
  type SafetyActor,
  type SafetyPermission,
} from "@repo/services/safety";
import { createServiceORPCError } from "../utils/service-error";
import type { SafetyTransportContext } from "./context";

const safetyErrorCodeMap = {
  SAFETY_UNAUTHENTICATED: "UNAUTHORIZED",
  SAFETY_FORBIDDEN: "FORBIDDEN",
  SAFETY_INVALID_INPUT: "BAD_REQUEST",
  SAFETY_DAILY_LIMIT_EXCEEDED: "CONFLICT",
  SAFETY_ACCOUNT_FROZEN: "FORBIDDEN",
  SAFETY_MERCHANT_NOT_FOUND: "NOT_FOUND",
  SAFETY_RECEIPT_NOT_FOUND: "NOT_FOUND",
  SAFETY_ANALYST_CASE_NOT_FOUND: "NOT_FOUND",
  SAFETY_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeSafety<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: safetyErrorCodeMap,
      fallbackMessage: "The safety operation failed",
    });
  }
}

function actorOf(context: SafetyTransportContext): SafetyActor {
  const userId = context.user?.id ?? context.paymentsActor?.userId;
  if (!userId) throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  if (context.user?.banned) {
    throw new ORPCError("FORBIDDEN", { message: "The operation is not permitted" });
  }
  return {
    userId,
    role: context.user?.role ?? context.paymentsActor?.role ?? "user",
  };
}

function requirePermission(
  context: SafetyTransportContext,
  permission: SafetyPermission,
): SafetyActor {
  const actor = actorOf(context);
  if (!hasSafetyPermission(actor.role, permission)) {
    throw new ORPCError("FORBIDDEN", { message: "The operation is not permitted" });
  }
  return actor;
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

export function createSafetyActions<TContext extends SafetyTransportContext>() {
  return {
    getOverview: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeSafety(async () => createSafetyService().getOverview(actorOf(context))),

    getDailyLimit: async ({ context, input }: Call<TContext, string | undefined>) =>
      await invokeSafety(async () =>
        createSafetyService().dailyLimitStatus(actorOf(context), input),
      ),

    checkPayment: async ({
      context,
      input,
    }: Call<TContext, { amountMinor: number; currency?: string }>) =>
      await invokeSafety(async () =>
        createSafetyService().assertPaymentAllowed(actorOf(context), input),
      ),

    listTrustedMerchants: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeSafety(async () => createSafetyService().listTrustedMerchants(actorOf(context))),

    setMerchantTrusted: async ({
      context,
      input,
    }: Call<TContext, { merchantId: string; trusted: boolean }>) =>
      await invokeSafety(async () =>
        createSafetyService().setMerchantTrusted(actorOf(context), input),
      ),

    freezeAccount: async ({ context, input }: Call<TContext, { reason?: string }>) =>
      await invokeSafety(async () => createSafetyService().freezeAccount(actorOf(context), input)),

    reportFraud: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        txnId?: string;
        checkoutSessionId?: string;
        merchantId?: string;
        reasonCodes?: string[];
        details?: string;
        receiptReference?: string;
      }
    >) =>
      await invokeSafety(async () => createSafetyService().reportFraud(actorOf(context), input)),

    listMyFraudReports: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeSafety(async () => createSafetyService().listMyFraudReports(actorOf(context))),

    verifyReceipt: async ({ context, input }: Call<TContext, { reference: string }>) =>
      await invokeSafety(async () => createSafetyService().verifyReceipt(actorOf(context), input)),

    analyst: {
      listCases: async ({
        context,
        input,
      }: Call<TContext, { limit?: number; cursor?: string; status?: string }>) =>
        await invokeSafety(async () => {
          requirePermission(context, "queue:read");
          return await createSafetyService().listAnalystCases(actorOf(context), input);
        }),

      getCase: async ({ context, input }: Call<TContext, { queueId: string }>) =>
        await invokeSafety(async () => {
          requirePermission(context, "queue:read");
          return await createSafetyService().getAnalystCase(actorOf(context), input.queueId);
        }),
    },

    privacy: {
      listHolds: async ({ context }: Call<TContext, Record<string, never>>) =>
        await invokeSafety(async () => {
          requirePermission(context, "audit:read");
          return await createSafetyService().listLegalHolds(actorOf(context));
        }),

      runRetentionSweep: async ({ context, input }: Call<TContext, { dryRun?: boolean }>) =>
        await invokeSafety(async () => {
          requirePermission(context, "retention:run");
          return await createSafetyService().runRetentionSweep(actorOf(context), input);
        }),

      createLegalHold: async ({
        context,
        input,
      }: Call<
        TContext,
        { subjectUserId: string; reason: string; reference?: string; expiresAt?: string }
      >) =>
        await invokeSafety(async () => {
          requirePermission(context, "retention:run");
          return await createSafetyService().createLegalHold(actorOf(context), input);
        }),

      releaseLegalHold: async ({
        context,
        input,
      }: Call<TContext, { holdId: string; subjectUserId: string }>) =>
        await invokeSafety(async () => {
          requirePermission(context, "retention:run");
          return await createSafetyService().releaseLegalHold(actorOf(context), input);
        }),
    },
  };
}
