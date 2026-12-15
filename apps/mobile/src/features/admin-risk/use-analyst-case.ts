import { useRef, useState } from "react";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { NO_ANALYST_ACTIONS, analystActionAvailability, parseReasonCodes } from "./analyst-model";
import {
  useClaimAnalystQueueItemMutation,
  useEscalateAnalystQueueItemMutation,
  useReopenAnalystQueueItemMutation,
  useReleaseAnalystQueueItemMutation,
  useSetAnalystDispositionMutation,
} from "./mutations";
import { riskErrorMessage, useAnalystDecisionsQuery, useAnalystQueueItemQuery } from "./queries";
import type { AnalystDisposition } from "./types";

/**
 * Analyst case workflow for the selected queue item: case detail, decision
 * log, disposition draft and lifecycle actions.
 */
export function useAnalystCase(selectedId: string | null) {
  const t = useAdminNativeT();
  const [notes, setNotes] = useState("");
  const [reasonCodes, setReasonCodes] = useState("");
  const [disposition, setDisposition] = useState<AnalystDisposition>("confirmed_fraud");
  const [actionError, setActionError] = useState<string | null>(null);
  const selectionRef = useRef(selectedId);
  selectionRef.current = selectedId;

  const itemQuery = useAnalystQueueItemQuery(selectedId);
  const decisions = useAnalystDecisionsQuery(selectedId);

  const claimMutation = useClaimAnalystQueueItemMutation();
  const releaseMutation = useReleaseAnalystQueueItemMutation();
  const disposeMutation = useSetAnalystDispositionMutation();
  const escalateMutation = useEscalateAnalystQueueItemMutation();
  const reopenMutation = useReopenAnalystQueueItemMutation();
  const mutations = [
    claimMutation,
    releaseMutation,
    disposeMutation,
    escalateMutation,
    reopenMutation,
  ];

  const selected = itemQuery.data ?? null;
  const pending = mutations.some((mutation) => mutation.isPending);

  function resetDraft(): void {
    setNotes("");
    setReasonCodes("");
    setDisposition("confirmed_fraud");
    setActionError(null);
    for (const mutation of mutations) mutation.reset();
  }

  async function run(queueId: string, action: () => Promise<unknown>): Promise<boolean> {
    setActionError(null);
    for (const mutation of mutations) mutation.reset();
    try {
      await action();
      return true;
    } catch (error) {
      if (selectionRef.current === queueId) {
        setActionError(riskErrorMessage(error, t("analystQueue.actionErrorTitle")));
      }
      return false;
    }
  }

  async function claim(): Promise<void> {
    const queueId = selectedId;
    if (!queueId) return;
    await run(queueId, () => claimMutation.mutateAsync({ queueId }));
  }

  async function release(): Promise<void> {
    const queueId = selectedId;
    if (!queueId) return;
    await run(queueId, () => releaseMutation.mutateAsync({ queueId }));
  }

  async function recordDisposition(): Promise<void> {
    const queueId = selectedId;
    if (!queueId) return;
    const trimmedNotes = notes.trim();
    const codes = parseReasonCodes(reasonCodes);
    const ok = await run(queueId, () =>
      disposeMutation.mutateAsync({
        queueId,
        disposition,
        ...(codes ? { reasonCodes: codes } : {}),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      }),
    );
    if (ok && selectionRef.current === queueId) {
      setNotes("");
      setReasonCodes("");
    }
  }

  async function escalate(): Promise<void> {
    const queueId = selectedId;
    if (!queueId) return;
    const trimmedNotes = notes.trim();
    const codes = parseReasonCodes(reasonCodes);
    const ok = await run(queueId, () =>
      escalateMutation.mutateAsync({
        queueId,
        ...(codes ? { reasonCodes: codes } : {}),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      }),
    );
    if (ok && selectionRef.current === queueId) {
      setNotes("");
      setReasonCodes("");
    }
  }

  async function reopen(): Promise<void> {
    const queueId = selectedId;
    if (!queueId) return;
    const trimmedNotes = notes.trim();
    const ok = await run(queueId, () =>
      reopenMutation.mutateAsync({
        queueId,
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      }),
    );
    if (ok && selectionRef.current === queueId) setNotes("");
  }

  return {
    selected,
    itemLoading: selectedId !== null && itemQuery.isPending,
    decisions: decisions.data?.items ?? [],
    decisionsLoading: selectedId !== null && decisions.isPending,
    decisionsErrorText: riskErrorMessage(decisions.error, t("analystQueue.decisionLogErrorTitle")),
    notes,
    setNotes,
    reasonCodes,
    setReasonCodes,
    disposition,
    setDisposition,
    pending,
    actionErrorText: actionError,
    availability: selected ? analystActionAvailability(selected.status) : NO_ANALYST_ACTIONS,
    claim,
    release,
    recordDisposition,
    escalate,
    reopen,
    resetDraft,
  };
}

export type AnalystCaseModel = ReturnType<typeof useAnalystCase>;
