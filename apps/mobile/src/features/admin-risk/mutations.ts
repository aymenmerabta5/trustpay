import { useMutation, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { blacklistQueryKey, fraudQueueQueryKey, riskRulesQueryKey } from "./queries";
import type { BlacklistEntry } from "./types";

export function useReviewRiskEventMutation() {
  const client = useQueryClient();
  return useMutation(
    orpc.payments.risk.reviewRiskEvent.mutationOptions({
      onSuccess: () => client.invalidateQueries({ queryKey: fraudQueueQueryKey() }),
    }),
  );
}

export function useUpdateRuleMutation() {
  const client = useQueryClient();
  return useMutation(
    orpc.payments.risk.updateRule.mutationOptions({
      onSuccess: () => client.invalidateQueries({ queryKey: riskRulesQueryKey() }),
    }),
  );
}

export function useSetAccountLockedMutation() {
  return useMutation(orpc.payments.risk.setAccountLocked.mutationOptions({}));
}

export function useBlacklistMutations() {
  const client = useQueryClient();
  const invalidate = () => client.invalidateQueries({ queryKey: blacklistQueryKey() });
  const add = useMutation(
    orpc.payments.risk.addBlacklistEntry.mutationOptions({ onSuccess: invalidate }),
  );
  const remove = useMutation(
    orpc.payments.risk.removeBlacklistEntry.mutationOptions({ onSuccess: invalidate }),
  );
  return {
    add,
    remove,
    pending: add.isPending || remove.isPending,
    removingKey: remove.isPending && remove.variables ? entryKey(remove.variables) : null,
    error: add.error ?? remove.error,
    resetError: () => {
      add.reset();
      remove.reset();
    },
  };
}

function entryKey(entry: BlacklistEntry): string {
  return `${entry.kind}:${entry.value}`;
}
