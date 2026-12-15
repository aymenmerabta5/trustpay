"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  nextActionKindLabelKey,
  relativeTimeCount,
  relativeTimeLabelKey,
  sortNextActions,
} from "./model";
import { nextActionsQueryOptions, resolveRiskControlError } from "./queries";
import { useRiskControlTranslations } from "./translations";
import type { RiskNextAction } from "./types";

/**
 * Next-actions workflow: deterministic priority list, selection and the label
 * helpers the panel needs. Renders nothing.
 */
export function useNextActions() {
  const translate = useRiskControlTranslations();
  const query = useQuery(nextActionsQueryOptions());
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const items = sortNextActions(query.data ?? []);
  const selected = items.find((item) => item.id === selectedId) ?? null;

  return {
    translate,
    items,
    selected,
    select: (id: string | null) => setSelectedId(id),
    isLoading: query.isPending,
    isEmpty: !query.isPending && items.length === 0,
    loadErrorText: query.error
      ? (resolveRiskControlError(query.error) ?? translate("nextActions.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
    labelOf: (item: RiskNextAction) => translate(nextActionKindLabelKey(item.kind)),
    relativeTimeOf: (iso: string, now: Date) =>
      translate(relativeTimeLabelKey(iso, now), { count: relativeTimeCount(iso, now) }),
  };
}

export type NextActionsViewProps = ReturnType<typeof useNextActions>;
