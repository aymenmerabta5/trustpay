import { useState } from "react";
import { usePlatformI18n, useTranslations } from "@/lib/i18n";
import { disputeErrorKey, isDisputeOpen, parseAmountToMinor, resolutionKey } from "./model";
import { useAdminDisputeEventsQuery, useAdminDisputeQuery, useAdminDisputesQuery } from "./queries";
import { useEscalateAdminDispute, useResolveAdminDispute } from "./mutations";
import { DISPUTE_RESOLUTIONS, type DisputeResolution } from "./types";

export function useAdminDisputes() {
  const t = useTranslations("disputes");
  const { locale } = usePlatformI18n();
  const queue = useAdminDisputesQuery();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detail = useAdminDisputeQuery(selectedId ?? "");
  const events = useAdminDisputeEventsQuery(selectedId ?? "");

  const [resolution, setResolution] = useState<DisputeResolution>("resolved_buyer");
  const [buyerAmount, setBuyerAmount] = useState("");
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const escalate = useEscalateAdminDispute();
  const resolve = useResolveAdminDispute();

  const item = detail.data ?? null;
  const canResolve = item !== null && isDisputeOpen(item.status);
  const canEscalate = item?.status === "open";
  const pending = escalate.isPending || resolve.isPending;

  function select(disputeId: string): void {
    escalate.reset();
    resolve.reset();
    setLocalError(null);
    setSelectedId(disputeId);
  }

  async function escalateSelected(): Promise<void> {
    if (!selectedId) return;
    setLocalError(null);
    try {
      await escalate.mutateAsync({ disputeId: selectedId });
    } catch {
      /* The mutation error is rendered by the section. */
    }
  }

  async function resolveSelected(): Promise<void> {
    if (!selectedId || !item) return;
    let amountMinor: number | undefined;
    if (resolution === "split") {
      const parsed = parseAmountToMinor(buyerAmount, item.currency);
      if (parsed === null) {
        setLocalError(t("errors.invalidAmount"));
        return;
      }
      amountMinor = parsed;
    }
    setLocalError(null);
    try {
      await resolve.mutateAsync({
        disputeId: selectedId,
        resolution,
        ...(note.trim() ? { resolutionNote: note.trim() } : {}),
        ...(amountMinor !== undefined ? { amountMinor } : {}),
      });
      setNote("");
      setBuyerAmount("");
    } catch {
      /* The mutation error is rendered by the section. */
    }
  }

  const mutationError = resolve.error ?? escalate.error;

  return {
    t,
    locale,
    queue: {
      items: queue.data?.items ?? [],
      loading: queue.isPending,
      error: queue.error ? t("admin.unavailable") : null,
      retry: () => {
        void queue.refetch();
      },
      selectedId,
      select,
    },
    selected: {
      item,
      loading: selectedId !== null && detail.isPending,
      events: events.data?.items ?? [],
      eventsLoading: selectedId !== null && events.isPending,
      canResolve,
      canEscalate,
    },
    form: {
      resolution,
      setResolution,
      buyerAmount,
      setBuyerAmount,
      note,
      setNote,
      resolutionOptions: DISPUTE_RESOLUTIONS.map((value) => ({
        value,
        label: t(resolutionKey(value)),
      })),
    },
    flow: {
      pending,
      displayedError: localError ?? (mutationError ? t(disputeErrorKey(mutationError)) : null),
      dismissError: () => {
        escalate.reset();
        resolve.reset();
        setLocalError(null);
      },
      escalateSelected: () => void escalateSelected(),
      resolveSelected: () => void resolveSelected(),
    },
  };
}

export type AdminDisputesModel = ReturnType<typeof useAdminDisputes>;
