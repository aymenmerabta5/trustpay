"use client";
import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { usePlatformI18n } from "@/lib/i18n";
import { parseReasonCodes } from "./model";
import { useAnalystQueueActions } from "./mutations";
import { riskErrorMessage, useAnalystDecisionsQuery, useAnalystQueueQuery } from "./queries";
import { analystDispositionFormSchema } from "./schema";
import type { AnalystDisposition, AnalystQueueFilters } from "./types";

/** Analyst queue workflow: filters, selection, claim and disposition. */
export function useQueueReview() {
  const t = useAdminNativeT();
  const { locale } = usePlatformI18n();
  const [filters, setFilters] = useState<AnalystQueueFilters>({});
  const query = useAnalystQueueQuery(filters);
  const actions = useAnalystQueueActions();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const decisions = useAnalystDecisionsQuery(selectedId);

  const items = query.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const busy = actions.pending;

  const form = useForm({
    defaultValues: {
      disposition: "confirmed_fraud" as AnalystDisposition,
      reasonCodes: "",
      notes: "",
      simulated: false,
    },
    validators: { onSubmit: analystDispositionFormSchema() },
    onSubmit: async ({ value }) => {
      if (!selectedId) return;
      const ok = await actions.dispose({
        queueId: selectedId,
        disposition: value.disposition,
        reasonCodes: parseReasonCodes(value.reasonCodes),
        notes: value.notes || undefined,
        simulated: value.simulated,
      });
      if (ok) form.reset();
    },
  });

  async function claim(): Promise<void> {
    if (!selectedId) return;
    actions.resetError();
    await actions.claim({ queueId: selectedId });
  }

  async function release(): Promise<void> {
    if (!selectedId) return;
    actions.resetError();
    await actions.release({ queueId: selectedId });
  }

  async function escalate(): Promise<void> {
    if (!selectedId) return;
    actions.resetError();
    await actions.escalate({
      queueId: selectedId,
      notes: form.getFieldValue("notes") || undefined,
      reasonCodes: parseReasonCodes(form.getFieldValue("reasonCodes")),
    });
  }

  async function reopen(): Promise<void> {
    if (!selectedId) return;
    actions.resetError();
    await actions.reopen({ queueId: selectedId });
  }

  async function override(disposition: AnalystDisposition): Promise<void> {
    if (!selectedId) return;
    actions.resetError();
    await actions.override({
      queueId: selectedId,
      disposition,
      notes: form.getFieldValue("notes") || undefined,
    });
  }

  return {
    t,
    locale,
    items,
    filters,
    setFilters,
    isLoading: query.isPending,
    loadErrorText: riskErrorMessage(query.error, t("queue.errorTitle")),
    retry: () => {
      void query.refetch();
    },
    selected,
    selectItem: (queueId: string | null) => {
      actions.resetError();
      setSelectedId(queueId);
    },
    decisions: decisions.data?.items ?? [],
    decisionsLoading: decisions.isPending,
    form,
    busy,
    actionErrorText: riskErrorMessage(actions.error, t("queue.actionErrorTitle")),
    claim,
    release,
    escalate,
    reopen,
    override,
  };
}

export type QueueReviewModel = ReturnType<typeof useQueueReview>;
