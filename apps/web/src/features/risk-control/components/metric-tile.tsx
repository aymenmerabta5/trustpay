"use client";

import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { RiskControlTone } from "../model";
import { ToneBadge } from "./badges";

export function MetricTile({
  label,
  value,
  hint,
  tone = "neutral",
  loading = false,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: RiskControlTone;
  /** Shows a skeleton instead of a fabricated zero while the source is pending. */
  loading?: boolean;
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card p-4 shadow-surface">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      {loading ? (
        <Skeleton aria-hidden className="h-8 w-20" />
      ) : (
        <span className="text-2xl font-semibold tabular-nums tracking-tight">{value}</span>
      )}
      {!loading && hint ? <ToneBadge tone={tone}>{hint}</ToneBadge> : null}
    </div>
  );
}
