"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  analystDecisionsQueryKey,
  analystQueueQueryKey,
  approvalsQueryKey,
  controlStateQueryKey,
  eventsQueryKey,
  nextActionsQueryKey,
  runDetailCollectionQueryKey,
  runDetailQueryKey,
  runsQueryKey,
} from "./queries";
import type {
  ApproveActionInput,
  CancelRunInput,
  ClaimQueueItemInput,
  DenyActionInput,
  DispositionQueueItemInput,
  EscalateQueueItemInput,
  OverrideQueueItemInput,
  ReleaseQueueItemInput,
  ReopenQueueItemInput,
  RequestTier2Input,
  RevokeActionInput,
  StartTier3SweepInput,
  UpdateControlStateInput,
} from "./types";

/**
 * Remote writes for Mission Control. Every mutation owns its pending/error
 * state and invalidates the views the server change can affect. There are no
 * optimistic writes: approval, revocation and kill switches stay authoritative
 * on the server.
 */

type ControlView = "state" | "events" | "runs" | "runDetail" | "approvals" | "nextActions";

function useInvalidateControlViews() {
  const queryClient = useQueryClient();
  return async (views: readonly ControlView[], runId?: string): Promise<void> => {
    const jobs: Promise<unknown>[] = [];
    for (const view of new Set(views)) {
      switch (view) {
        case "state":
          jobs.push(queryClient.invalidateQueries({ queryKey: controlStateQueryKey() }));
          break;
        case "events":
          jobs.push(queryClient.invalidateQueries({ queryKey: eventsQueryKey() }));
          break;
        case "runs":
          jobs.push(queryClient.invalidateQueries({ queryKey: runsQueryKey() }));
          break;
        case "runDetail":
          jobs.push(
            queryClient.invalidateQueries({
              queryKey: runId ? runDetailQueryKey(runId) : runDetailCollectionQueryKey(),
            }),
          );
          break;
        case "approvals":
          jobs.push(queryClient.invalidateQueries({ queryKey: approvalsQueryKey() }));
          break;
        case "nextActions":
          jobs.push(queryClient.invalidateQueries({ queryKey: nextActionsQueryKey() }));
          break;
      }
    }
    await Promise.all(jobs);
  };
}

/** Reset, run and report success without leaking the error to the caller. */
async function attempt<TInput>(
  mutation: { reset: () => void; mutateAsync: (input: TInput) => Promise<unknown> },
  input: TInput,
): Promise<boolean> {
  mutation.reset();
  try {
    await mutation.mutateAsync(input);
    return true;
  } catch {
    return false;
  }
}

// --- Control state -------------------------------------------------------

export function useUpdateControlStateMutation() {
  const invalidate = useInvalidateControlViews();
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: UpdateControlStateInput) =>
      orpcClient.payments.risk.control.updateState(input),
    onSuccess: () => invalidate(["state", "events", "nextActions"]),
  });
  return {
    run: (input: UpdateControlStateInput) => attempt(mutation, input),
    data: mutation.data ?? null,
    pending: mutation.isPending,
    error: mutation.error,
    resetError: () => mutation.reset(),
  };
}

// --- Runs ----------------------------------------------------------------

export function useCancelRunMutation() {
  const invalidate = useInvalidateControlViews();
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: CancelRunInput) => orpcClient.payments.risk.control.cancelRun(input),
    onSuccess: (_run, input) =>
      invalidate(["runs", "runDetail", "events", "nextActions"], input.runId),
  });
  return {
    run: (input: CancelRunInput) => attempt(mutation, input),
    data: mutation.data ?? null,
    pending: mutation.isPending,
    error: mutation.error,
    resetError: () => mutation.reset(),
  };
}

export function useRequestTier2Mutation() {
  const invalidate = useInvalidateControlViews();
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: RequestTier2Input) => orpcClient.payments.risk.control.requestTier2(input),
    onSuccess: () => invalidate(["runs", "events", "nextActions"]),
  });
  return {
    run: (input: RequestTier2Input) => attempt(mutation, input),
    data: mutation.data ?? null,
    pending: mutation.isPending,
    error: mutation.error,
    resetError: () => mutation.reset(),
  };
}

export function useStartTier3SweepMutation() {
  const invalidate = useInvalidateControlViews();
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: StartTier3SweepInput) =>
      orpcClient.payments.risk.control.startTier3Sweep(input),
    onSuccess: () => invalidate(["runs", "events", "nextActions"]),
  });
  return {
    run: (input: StartTier3SweepInput) => attempt(mutation, input),
    data: mutation.data ?? null,
    pending: mutation.isPending,
    error: mutation.error,
    resetError: () => mutation.reset(),
  };
}

// --- Action gateway ------------------------------------------------------

function useActionDecisionMutations() {
  const invalidate = useInvalidateControlViews();
  const invalidateActionViews = () =>
    invalidate(["approvals", "runDetail", "events", "nextActions"]);

  const approve = useMutation({
    retry: false,
    mutationFn: (input: ApproveActionInput) =>
      orpcClient.payments.risk.control.approveAction(input),
    onSuccess: invalidateActionViews,
  });
  const deny = useMutation({
    retry: false,
    mutationFn: (input: DenyActionInput) => orpcClient.payments.risk.control.denyAction(input),
    onSuccess: invalidateActionViews,
  });
  const revoke = useMutation({
    retry: false,
    mutationFn: (input: RevokeActionInput) => orpcClient.payments.risk.control.revokeAction(input),
    onSuccess: invalidateActionViews,
  });

  return { approve, deny, revoke };
}

export function useApproveActionMutation() {
  const { approve } = useActionDecisionMutations();
  return {
    run: (input: ApproveActionInput) => attempt(approve, input),
    data: approve.data ?? null,
    pending: approve.isPending,
    error: approve.error,
    resetError: () => approve.reset(),
  };
}

export function useDenyActionMutation() {
  const { deny } = useActionDecisionMutations();
  return {
    run: (input: DenyActionInput) => attempt(deny, input),
    data: deny.data ?? null,
    pending: deny.isPending,
    error: deny.error,
    resetError: () => deny.reset(),
  };
}

export function useRevokeActionMutation() {
  const { revoke } = useActionDecisionMutations();
  return {
    run: (input: RevokeActionInput) => attempt(revoke, input),
    data: revoke.data ?? null,
    pending: revoke.isPending,
    error: revoke.error,
    resetError: () => revoke.reset(),
  };
}

// --- Analyst cases -------------------------------------------------------

/**
 * Queue lifecycle for one case. Every write invalidates the case list, the
 * selected case's decision log, the control feed and the next-action panel;
 * the server remains authoritative (no optimistic writes).
 */
function useCaseActionMutations() {
  const queryClient = useQueryClient();
  const invalidateCaseViews = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: analystQueueQueryKey() }),
      queryClient.invalidateQueries({ queryKey: analystDecisionsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: eventsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: nextActionsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: runsQueryKey() }),
    ]);
  };

  const claim = useMutation({
    retry: false,
    mutationFn: (input: ClaimQueueItemInput) =>
      orpcClient.payments.risk.claimAnalystQueueItem(input),
    onSuccess: invalidateCaseViews,
  });
  const release = useMutation({
    retry: false,
    mutationFn: (input: ReleaseQueueItemInput) =>
      orpcClient.payments.risk.releaseAnalystQueueItem(input),
    onSuccess: invalidateCaseViews,
  });
  const dispose = useMutation({
    retry: false,
    mutationFn: (input: DispositionQueueItemInput) =>
      orpcClient.payments.risk.setAnalystDisposition(input),
    onSuccess: invalidateCaseViews,
  });
  const escalate = useMutation({
    retry: false,
    mutationFn: (input: EscalateQueueItemInput) =>
      orpcClient.payments.risk.escalateAnalystQueueItem(input),
    onSuccess: invalidateCaseViews,
  });
  const reopen = useMutation({
    retry: false,
    mutationFn: (input: ReopenQueueItemInput) =>
      orpcClient.payments.risk.reopenAnalystQueueItem(input),
    onSuccess: invalidateCaseViews,
  });
  const override = useMutation({
    retry: false,
    mutationFn: (input: OverrideQueueItemInput) =>
      orpcClient.payments.risk.overrideAnalystDisposition(input),
    onSuccess: invalidateCaseViews,
  });

  return { claim, release, dispose, escalate, reopen, override };
}

export function useAnalystQueueActions() {
  const { claim, release, dispose, escalate, reopen, override } = useCaseActionMutations();
  const all = [claim, release, dispose, escalate, reopen, override];
  const error = all.find((mutation) => mutation.error)?.error ?? null;
  return {
    claim: (input: ClaimQueueItemInput) => attempt(claim, input),
    release: (input: ReleaseQueueItemInput) => attempt(release, input),
    dispose: (input: DispositionQueueItemInput) => attempt(dispose, input),
    escalate: (input: EscalateQueueItemInput) => attempt(escalate, input),
    reopen: (input: ReopenQueueItemInput) => attempt(reopen, input),
    override: (input: OverrideQueueItemInput) => attempt(override, input),
    pending: all.some((mutation) => mutation.isPending),
    error,
    resetError: () => {
      for (const mutation of all) mutation.reset();
    },
  };
}
