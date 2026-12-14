import { useMutation, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import {
  blacklistQueryKey,
  fraudQueueQueryKey,
  riskRulesQueryKey,
  useInvalidateAnalystQueue,
} from "./queries";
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

// --- QR fraud analyst queue lifecycle actions ---

export function useClaimAnalystQueueItemMutation() {
  const invalidate = useInvalidateAnalystQueue();
  return useMutation(
    orpc.payments.risk.claimAnalystQueueItem.mutationOptions({ onSuccess: () => invalidate() }),
  );
}

export function useReleaseAnalystQueueItemMutation() {
  const invalidate = useInvalidateAnalystQueue();
  return useMutation(
    orpc.payments.risk.releaseAnalystQueueItem.mutationOptions({ onSuccess: () => invalidate() }),
  );
}

export function useSetAnalystDispositionMutation() {
  const invalidate = useInvalidateAnalystQueue();
  return useMutation(
    orpc.payments.risk.setAnalystDisposition.mutationOptions({ onSuccess: () => invalidate() }),
  );
}

export function useEscalateAnalystQueueItemMutation() {
  const invalidate = useInvalidateAnalystQueue();
  return useMutation(
    orpc.payments.risk.escalateAnalystQueueItem.mutationOptions({ onSuccess: () => invalidate() }),
  );
}

export function useReopenAnalystQueueItemMutation() {
  const invalidate = useInvalidateAnalystQueue();
  return useMutation(
    orpc.payments.risk.reopenAnalystQueueItem.mutationOptions({ onSuccess: () => invalidate() }),
  );
}
