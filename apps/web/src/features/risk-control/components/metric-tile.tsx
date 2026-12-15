"use client";

import type * as React from "react";
import type { RiskControlTone } from "../model";
import { ToneBadge } from "./badges";

export function MetricTile({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: RiskControlTone;
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card p-4 shadow-surface">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <span className="text-2xl font-semibold tabular-nums tracking-tight">{value}</span>
      {hint ? <ToneBadge tone={tone}>{hint}</ToneBadge> : null}
    </div>
  );
}
