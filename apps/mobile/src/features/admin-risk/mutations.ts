import { useMutation, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import {
  blacklistQueryKey,
  fraudQueueQueryKey,
  riskRulesQueryKey,
  useInvalidateAnalystQueue,
} from "./queries";
import type { AnalystDisposition, BlacklistEntry, ScoredPayment } from "./types";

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

export interface AnalystQueueActionInput {
  queueId: string;
  disposition?: AnalystDisposition;
  reasonCodes?: string[];
  notes?: string;
  simulated?: boolean;
  analystId?: string;
}

/** Claim / dispose / escalate / reopen / override for one analyst queue item. */
export function useAnalystQueueActions() {
  const invalidate = useInvalidateAnalystQueue();
  const onSuccess = () => invalidate();
  const claim = useMutation(
    orpc.payments.risk.claimAnalystQueueItem.mutationOptions({ onSuccess }),
  );
  const release = useMutation(
    orpc.payments.risk.releaseAnalystQueueItem.mutationOptions({ onSuccess }),
  );
  const dispose = useMutation(
    orpc.payments.risk.setAnalystDisposition.mutationOptions({ onSuccess }),
  );
  const escalate = useMutation(
    orpc.payments.risk.escalateAnalystQueueItem.mutationOptions({ onSuccess }),
  );
  const reopen = useMutation(
    orpc.payments.risk.reopenAnalystQueueItem.mutationOptions({ onSuccess }),
  );
  const override = useMutation(
    orpc.payments.risk.overrideAnalystDisposition.mutationOptions({ onSuccess }),
  );

  const all = [claim, release, dispose, escalate, reopen, override];
  return {
    async claim(input: AnalystQueueActionInput): Promise<boolean> {
      claim.reset();
      try {
        await claim.mutateAsync({ queueId: input.queueId });
        return true;
      } catch {
        return false;
      }
    },
    async release(input: AnalystQueueActionInput): Promise<boolean> {
      release.reset();
      try {
        await release.mutateAsync({ queueId: input.queueId });
        return true;
      } catch {
        return false;
      }
    },
    async dispose(input: AnalystQueueActionInput): Promise<boolean> {
      dispose.reset();
      try {
        await dispose.mutateAsync({
          queueId: input.queueId,
          disposition: input.disposition ?? "legitimate",
          reasonCodes: input.reasonCodes,
          notes: input.notes,
          simulated: input.simulated,
        });
        return true;
      } catch {
        return false;
      }
    },
    async escalate(input: AnalystQueueActionInput): Promise<boolean> {
      escalate.reset();
      try {
        await escalate.mutateAsync({
          queueId: input.queueId,
          reasonCodes: input.reasonCodes,
          notes: input.notes,
        });
        return true;
      } catch {
        return false;
      }
    },
    async reopen(input: AnalystQueueActionInput): Promise<boolean> {
      reopen.reset();
      try {
        await reopen.mutateAsync({ queueId: input.queueId, notes: input.notes });
        return true;
      } catch {
        return false;
      }
    },
    async override(input: AnalystQueueActionInput): Promise<boolean> {
      override.reset();
      try {
        await override.mutateAsync({
          queueId: input.queueId,
          disposition: input.disposition ?? "legitimate",
          reasonCodes: input.reasonCodes,
          notes: input.notes,
        });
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
  qrPayload?: string;
  qrSource?: "camera" | "gallery" | "url";
  subjectId?: string;
}

export function useScorePaymentMutation() {
  const invalidate = useInvalidateAnalystQueue();
  const mutation = useMutation(
    orpc.payments.risk.scoreQrPayment.mutationOptions({
      onSuccess: () => invalidate(),
    }),
  );
  return {
    async run(input: ScorePaymentInput): Promise<ScoredPayment | null> {
      mutation.reset();
      try {
        return await mutation.mutateAsync({
          amountDzd: input.amountDzd,
          channel: input.channel,
          merchantWilaya: input.merchantWilaya,
          payerHomeWilaya: input.payerHomeWilaya,
          ipWilaya: input.ipWilaya,
          deviceOs: input.deviceOs,
          deviceAgeDays: input.deviceAgeDays,
          failedPins1h: input.failedPins1h,
          subjectId: input.subjectId,
          ...(input.qrPayload
            ? { qrPayload: input.qrPayload, qrSource: input.qrSource ?? "camera" }
            : {}),
          velocity: {
            payerTxnCount1h: input.payerTxnCount1h,
            deviceTxnCount1h: input.deviceTxnCount1h,
            merchantTxnCount1h: input.merchantTxnCount1h,
          },
        });
      } catch {
        return null;
      }
    },
    data: mutation.data ?? null,
    pending: mutation.isPending,
    error: mutation.error,
    reset: () => mutation.reset(),
  };
}
