"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  blacklistQueryKey,
  fraudQueueQueryKey,
  riskRulesQueryKey,
  analystQueueQueryKey,
  fraudMetricsQueryKey,
  fraudModelsQueryKey,
  monitoringOverviewQueryKey,
} from "./queries";
import type { BlacklistEntry, ReviewDecision } from "./types";

/**
 * Remote writes for the risk-admin screens. Each hook owns one mutation,
 * its pending/error state, and the cache invalidation for its list.
 */

export interface ReviewRiskEventInput {
  eventId: string;
  decision: ReviewDecision;
  note?: string;
}

export function useReviewRiskEventMutation() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: ReviewRiskEventInput) => orpcClient.payments.risk.reviewRiskEvent(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: fraudQueueQueryKey() });
    },
  });
  return {
    async run(input: ReviewRiskEventInput): Promise<boolean> {
      mutation.reset();
      try {
        await mutation.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    pending: mutation.isPending,
    pendingEventId: mutation.isPending ? (mutation.variables?.eventId ?? null) : null,
    error: mutation.error,
    resetError: () => mutation.reset(),
  };
}

export interface UpdateRuleInput {
  ruleId: string;
  action?: "allow" | "challenge" | "hold" | "block";
  scoreContribution?: number;
  priority?: number;
  enabled?: boolean;
  condition?: Record<string, unknown>;
}

export function useUpdateRuleMutation() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: UpdateRuleInput) => orpcClient.payments.risk.updateRule(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: riskRulesQueryKey() });
    },
  });
  return {
    async run(input: UpdateRuleInput): Promise<boolean> {
      mutation.reset();
      try {
        await mutation.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    pending: mutation.isPending,
    pendingRuleId: mutation.isPending ? (mutation.variables?.ruleId ?? null) : null,
    error: mutation.error,
    resetError: () => mutation.reset(),
  };
}

export interface SetAccountLockedInput {
  userId: string;
  locked: boolean;
  reason?: string;
}

export function useSetAccountLockedMutation() {
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: SetAccountLockedInput) => orpcClient.payments.risk.setAccountLocked(input),
  });
  return {
    async run(input: SetAccountLockedInput): Promise<boolean> {
      mutation.reset();
      try {
        await mutation.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    pending: mutation.isPending,
    error: mutation.error,
    resetError: () => mutation.reset(),
  };
}

export function useBlacklistMutations() {
  const queryClient = useQueryClient();
  const invalidate = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: blacklistQueryKey() });
  };
  const add = useMutation({
    retry: false,
    mutationFn: (entry: BlacklistEntry) => orpcClient.payments.risk.addBlacklistEntry(entry),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    retry: false,
    mutationFn: (entry: BlacklistEntry) => orpcClient.payments.risk.removeBlacklistEntry(entry),
    onSuccess: invalidate,
  });
  return {
    async addEntry(entry: BlacklistEntry): Promise<boolean> {
      add.reset();
      remove.reset();
      try {
        await add.mutateAsync(entry);
        return true;
      } catch {
        return false;
      }
    },
    async removeEntry(entry: BlacklistEntry): Promise<boolean> {
      add.reset();
      remove.reset();
      try {
        await remove.mutateAsync(entry);
        return true;
      } catch {
        return false;
      }
    },
    pending: add.isPending || remove.isPending,
    removingKey:
      remove.isPending && remove.variables
        ? `${remove.variables.kind}:${remove.variables.value}`
        : null,
    error: add.error ?? remove.error,
    resetError: () => {
      add.reset();
      remove.reset();
    },
  };
}

// --- C1 QR fraud detection ---

function useInvalidateAnalystViews() {
  const queryClient = useQueryClient();
  return async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: analystQueueQueryKey() }),
      queryClient.invalidateQueries({ queryKey: fraudMetricsQueryKey() }),
    ]);
  };
}

export interface AnalystQueueActionInput {
  queueId: string;
  disposition?: "confirmed_fraud" | "legitimate" | "escalated";
  reasonCodes?: string[];
  notes?: string;
  simulated?: boolean;
  analystId?: string;
}

/** Claim / dispose / escalate / reopen / override for one queue item. */
export function useAnalystQueueActions() {
  const invalidate = useInvalidateAnalystViews();
  const claim = useMutation({
    retry: false,
    mutationFn: (input: AnalystQueueActionInput) =>
      orpcClient.payments.risk.claimAnalystQueueItem({ queueId: input.queueId }),
    onSuccess: invalidate,
  });
  const release = useMutation({
    retry: false,
    mutationFn: (input: AnalystQueueActionInput) =>
      orpcClient.payments.risk.releaseAnalystQueueItem({ queueId: input.queueId }),
    onSuccess: invalidate,
  });
  const dispose = useMutation({
    retry: false,
    mutationFn: (input: AnalystQueueActionInput) =>
      orpcClient.payments.risk.setAnalystDisposition({
        queueId: input.queueId,
        disposition: input.disposition ?? "legitimate",
        reasonCodes: input.reasonCodes,
        notes: input.notes,
        simulated: input.simulated,
      }),
    onSuccess: invalidate,
  });
  const escalate = useMutation({
    retry: false,
    mutationFn: (input: AnalystQueueActionInput) =>
      orpcClient.payments.risk.escalateAnalystQueueItem({
        queueId: input.queueId,
        reasonCodes: input.reasonCodes,
        notes: input.notes,
      }),
    onSuccess: invalidate,
  });
  const reopen = useMutation({
    retry: false,
    mutationFn: (input: AnalystQueueActionInput) =>
      orpcClient.payments.risk.reopenAnalystQueueItem({
        queueId: input.queueId,
        notes: input.notes,
      }),
    onSuccess: invalidate,
  });
  const override = useMutation({
    retry: false,
    mutationFn: (input: AnalystQueueActionInput) =>
      orpcClient.payments.risk.overrideAnalystDisposition({
        queueId: input.queueId,
        disposition: input.disposition ?? "legitimate",
        reasonCodes: input.reasonCodes,
        notes: input.notes,
      }),
    onSuccess: invalidate,
  });
  const assign = useMutation({
    retry: false,
    mutationFn: (input: AnalystQueueActionInput) =>
      orpcClient.payments.risk.assignAnalystQueueItem({
        queueId: input.queueId,
        analystId: input.analystId ?? "",
      }),
    onSuccess: invalidate,
  });

  const all = [claim, release, dispose, escalate, reopen, override, assign];
  return {
    async claim(input: AnalystQueueActionInput) {
      claim.reset();
      try {
        await claim.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    async release(input: AnalystQueueActionInput) {
      release.reset();
      try {
        await release.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    async dispose(input: AnalystQueueActionInput) {
      dispose.reset();
      try {
        await dispose.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    async escalate(input: AnalystQueueActionInput) {
      escalate.reset();
      try {
        await escalate.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    async reopen(input: AnalystQueueActionInput) {
      reopen.reset();
      try {
        await reopen.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    async override(input: AnalystQueueActionInput) {
      override.reset();
      try {
        await override.mutateAsync(input);
        return true;
      } catch {
        return false;
      }
    },
    pending: all.some((mutation) => mutation.isPending),
    error: all.find((mutation) => mutation.error)?.error ?? null,
    resetError: () => {
      for (const mutation of all) mutation.reset();
    },
  };
}

export interface ScorePaymentInput {
  amountDzd: number;
  channel: "tpe" | "internet" | "mobile" | "p2p";
  merchantWilaya: string;
  payerHomeWilaya: string;
  ipWilaya: string;
  deviceOs: string;
  deviceAgeDays: number;
  failedPins1h: number;
  payerTxnCount1h: number;
  deviceTxnCount1h: number;
  merchantTxnCount1h: number;
  subjectId?: string;
  qrPayload?: string;
  qrSource?: "camera" | "gallery" | "url";
}

export function useScorePaymentMutation() {
  const invalidate = useInvalidateAnalystViews();
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: ScorePaymentInput) =>
      orpcClient.payments.risk.scoreQrPayment({
        amountDzd: input.amountDzd,
        channel: input.channel,
        merchantWilaya: input.merchantWilaya,
        payerHomeWilaya: input.payerHomeWilaya,
        ipWilaya: input.ipWilaya,
        deviceOs: input.deviceOs,
        deviceAgeDays: input.deviceAgeDays,
        failedPins1h: input.failedPins1h,
        subjectId: input.subjectId,
        qrPayload: input.qrPayload,
        qrSource: input.qrSource,
        velocity: {
          payerTxnCount1h: input.payerTxnCount1h,
          deviceTxnCount1h: input.deviceTxnCount1h,
          merchantTxnCount1h: input.merchantTxnCount1h,
        },
      }),
    onSuccess: invalidate,
  });
  return {
    async run(input: ScorePaymentInput) {
      mutation.reset();
      try {
        return await mutation.mutateAsync(input);
      } catch {
        return null;
      }
    },
    data: mutation.data ?? null,
    pending: mutation.isPending,
    error: mutation.error,
    reset: () => mutation.reset(),
    resetError: () => mutation.reset(),
  };
}

// --- Monitoring, champion/challenger, provenance ---

/**
 * Admin actions for the monitoring dashboard: run the drift job, acknowledge
 * an alert, move the model registry pointer and verify the audit chains.
 */
export function useMonitoringActions() {
  const queryClient = useQueryClient();
  const invalidate = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: monitoringOverviewQueryKey() }),
      queryClient.invalidateQueries({ queryKey: fraudModelsQueryKey() }),
    ]);
  };
  const runDrift = useMutation({
    retry: false,
    mutationFn: () => orpcClient.payments.risk.runDriftSnapshot({}),
    onSuccess: invalidate,
  });
  const acknowledge = useMutation({
    retry: false,
    mutationFn: (alertId: string) => orpcClient.payments.risk.acknowledgeDriftAlert({ alertId }),
    onSuccess: invalidate,
  });
  const activate = useMutation({
    retry: false,
    mutationFn: (modelId: string) => orpcClient.payments.risk.activateFraudModel({ modelId }),
    onSuccess: invalidate,
  });
  const startShadow = useMutation({
    retry: false,
    mutationFn: (modelId: string) => orpcClient.payments.risk.startModelShadow({ modelId }),
    onSuccess: invalidate,
  });
  const rollback = useMutation({
    retry: false,
    mutationFn: () => orpcClient.payments.risk.rollbackFraudModel({}),
    onSuccess: invalidate,
  });
  const verify = useMutation({
    retry: false,
    mutationFn: () => orpcClient.payments.risk.verifyRiskAuditChains({}),
  });

  return {
    async runDrift(): Promise<boolean> {
      runDrift.reset();
      try {
        await runDrift.mutateAsync();
        return true;
      } catch {
        return false;
      }
    },
    async acknowledgeAlert(alertId: string): Promise<boolean> {
      acknowledge.reset();
      try {
        await acknowledge.mutateAsync(alertId);
        return true;
      } catch {
        return false;
      }
    },
    async activateModel(modelId: string): Promise<boolean> {
      activate.reset();
      try {
        await activate.mutateAsync(modelId);
        return true;
      } catch {
        return false;
      }
    },
    async startShadow(modelId: string): Promise<boolean> {
      startShadow.reset();
      try {
        await startShadow.mutateAsync(modelId);
        return true;
      } catch {
        return false;
      }
    },
    async rollback(): Promise<boolean> {
      rollback.reset();
      try {
        await rollback.mutateAsync();
        return true;
      } catch {
        return false;
      }
    },
    async verifyChains() {
      verify.reset();
      try {
        return await verify.mutateAsync();
      } catch {
        return null;
      }
    },
    pending:
      runDrift.isPending ||
      acknowledge.isPending ||
      activate.isPending ||
      startShadow.isPending ||
      rollback.isPending ||
      verify.isPending,
    verification: verify.data ?? null,
    error:
      runDrift.error ??
      acknowledge.error ??
      activate.error ??
      startShadow.error ??
      rollback.error ??
      verify.error ??
      null,
    resetError: () => {
      for (const mutation of [runDrift, acknowledge, activate, startShadow, rollback, verify]) {
        mutation.reset();
      }
    },
  };
}
