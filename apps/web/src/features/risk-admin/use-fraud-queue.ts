"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import { useAppForm } from "@/components/ui/form";
import { useReviewRiskEventMutation } from "./mutations";
import { resolveRiskError, useFraudQueueQuery } from "./queries";
import { reviewRiskEventSchema, type ReviewFormValues } from "./schema";
import { useRiskTranslations } from "./use-risk-translations";
import type { ReviewDecision } from "./types";

/** Fraud queue workflow: held/challenged events plus the review decision. */
export function useFraudQueue() {
  const translate = useRiskTranslations();
  const locale = useLocale();
  const query = useFraudQueueQuery();
  const review = useReviewRiskEventMutation();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const defaultValues: ReviewFormValues = { decision: "allow", note: "" };
  const form = useAppForm({
    defaultValues,
    validators: { onSubmit: reviewRiskEventSchema(translate) },
    onSubmit: async ({ value }) => {
      if (!selectedId) return;
      const ok = await review.run({
        eventId: selectedId,
        decision: value.decision,
        note: value.note,
      });
      if (ok) {
        form.reset();
        setSelectedId(null);
      }
    },
  });

  const items = query.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;

  async function decide(decision: ReviewDecision): Promise<void> {
    if (!selectedId) return;
    form.setFieldValue("decision", decision);
    await form.handleSubmit();
  }

  return {
    translate,
    locale,
    items,
    isLoading: query.isPending,
    isFetching: query.isFetching,
    loadErrorText: query.error
      ? (resolveRiskError(query.error) ?? translate("fraud.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
    selected,
    selectEvent: (eventId: string | null) => {
      review.resetError();
      setSelectedId(eventId);
    },
    form,
    pending: review.pending,
    pendingEventId: review.pendingEventId,
    reviewErrorText: review.error
      ? (resolveRiskError(review.error) ?? translate("fraud.reviewErrorTitle"))
      : null,
    approve: () => decide("allow"),
    reject: () => decide("block"),
    dismiss: () => decide("dismiss"),
  };
}

export type FraudQueueViewProps = ReturnType<typeof useFraudQueue>;
