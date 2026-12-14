import { useState } from "react";
import { usePlatformI18n } from "@/lib/i18n";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { useReviewRiskEventMutation } from "./mutations";
import { riskErrorMessage, useFraudQueueQuery } from "./queries";
import type { ReviewDecision } from "./types";

export function useFraudQueue() {
  const t = useAdminNativeT();
  const { locale } = usePlatformI18n();
  const query = useFraudQueueQuery();
  const review = useReviewRiskEventMutation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);

  const items = query.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;

  function selectEvent(eventId: string | null): void {
    review.reset();
    setNoteError(null);
    setSelectedId(eventId);
  }

  async function decide(decision: ReviewDecision): Promise<void> {
    if (!selectedId) return;
    const trimmed = note.trim();
    if (!trimmed) {
      setNoteError(t("fraud.noteRequired"));
      return;
    }
    setNoteError(null);
    try {
      await review.mutateAsync({ eventId: selectedId, decision, note: trimmed });
      setNote("");
      setSelectedId(null);
    } catch {
      /* The mutation error is rendered by the review panel. */
    }
  }

  return {
    t,
    locale,
    items,
    isLoading: query.isPending,
    isFetching: query.isFetching,
    loadErrorText: riskErrorMessage(query.error, t("fraud.errorTitle")),
    retry: () => {
      void query.refetch();
    },
    selected,
    selectEvent,
    note,
    setNote: (value: string) => {
      setNote(value);
      if (noteError) setNoteError(null);
    },
    noteError,
    pending: review.isPending,
    pendingEventId: review.isPending ? (review.variables?.eventId ?? null) : null,
    reviewErrorText: riskErrorMessage(review.error, t("fraud.reviewErrorTitle")),
    approve: () => decide("allow"),
    reject: () => decide("block"),
    dismiss: () => decide("dismiss"),
  };
}

export type FraudQueueModel = ReturnType<typeof useFraudQueue>;
