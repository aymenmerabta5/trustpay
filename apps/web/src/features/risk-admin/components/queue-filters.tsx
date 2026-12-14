"use client";

import { Button } from "@/components/ui/button";
import type { AnalystQueueFilters } from "../queries";
import type { RiskMessageKey, RiskTranslate } from "../translations";

const FILTERS: readonly {
  key: string;
  value: AnalystQueueFilters;
  label: RiskMessageKey;
}[] = [
  { key: "all", value: {}, label: "queue.filterAll" },
  { key: "pending", value: { status: "pending" }, label: "queue.status.pending" },
  { key: "in_review", value: { status: "in_review" }, label: "queue.status.in_review" },
  { key: "decided", value: { status: "decided" }, label: "queue.filterDecided" },
  { key: "escalated", value: { status: "escalated" }, label: "queue.filterEscalated" },
  { key: "simulated", value: { source: "simulated" }, label: "queue.filterSimulated" },
];

function sameFilter(left: AnalystQueueFilters, right: AnalystQueueFilters): boolean {
  return (
    (left.status ?? null) === (right.status ?? null) &&
    (left.disposition ?? null) === (right.disposition ?? null) &&
    (left.source ?? null) === (right.source ?? null)
  );
}

export interface QueueFiltersProps {
  filters: AnalystQueueFilters;
  translate: RiskTranslate;
  onFilterChange(filters: AnalystQueueFilters): void;
}

/** Status/source filter buttons for the analyst queue. */
export function QueueFilters({
  filters,
  translate,
  onFilterChange,
}: QueueFiltersProps): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={translate("queue.title")}>
      {FILTERS.map((filter) => {
        const active = sameFilter(filters, filter.value);
        return (
          <Button
            key={filter.key}
            type="button"
            size="sm"
            variant={active ? "default" : "outline"}
            aria-pressed={active}
            onClick={() => onFilterChange(filter.value)}
          >
            {translate(filter.label)}
          </Button>
        );
      })}
    </div>
  );
}
