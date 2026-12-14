"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import { blacklistQueryKey, fraudQueueQueryKey, riskRulesQueryKey } from "./queries";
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
