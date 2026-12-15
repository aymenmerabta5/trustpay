"use client";

import type * as React from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { RiskRunFilters } from "../queries";
import type { RiskAgentRunStatus, RiskAgentRunTier } from "../types";

/** Merge one run filter, dropping the key when the "all" value is chosen. */
export function withRunFilter(
  filters: RiskRunFilters,
  key: "tier" | "status",
  value: string,
): RiskRunFilters {
  const next: RiskRunFilters = { ...filters };
  if (value === "") delete next[key];
  else if (key === "tier") next.tier = value as RiskAgentRunTier;
  else next.status = value as RiskAgentRunStatus;
  return next;
}

export function FilterSelect({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}): React.JSX.Element {
  return (
    <div className="flex min-w-44 flex-col gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <Select items={items} value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}
