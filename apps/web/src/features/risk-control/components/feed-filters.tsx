"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import type { RiskEventSubjectType } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskControlEventSeverity } from "../types";

const SEVERITY_FILTERS: readonly (RiskControlEventSeverity | "all")[] = [
  "all",
  "critical",
  "warning",
  "info",
];

const SUBJECT_FILTERS: readonly (RiskEventSubjectType | "all")[] = [
  "all",
  "run",
  "case",
  "queue",
  "action",
  "event",
];

function FilterGroup<T extends string>({
  label,
  values,
  current,
  onChange,
  labelOf,
}: {
  label: string;
  values: readonly T[];
  current: T;
  onChange: (value: T) => void;
  labelOf: (value: T) => string;
}): React.JSX.Element {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      {values.map((value) => (
        <Button
          key={value}
          type="button"
          size="sm"
          variant={current === value ? "default" : "outline"}
          aria-pressed={current === value}
          onClick={() => onChange(value)}
        >
          {labelOf(value)}
        </Button>
      ))}
    </div>
  );
}

export interface FeedFiltersProps {
  translate: RiskControlTranslate;
  severity: RiskControlEventSeverity | "all";
  subject: RiskEventSubjectType | "all";
  onSeverityChange: (value: RiskControlEventSeverity | "all") => void;
  onSubjectChange: (value: RiskEventSubjectType | "all") => void;
}

/** Local-only filters; the feed itself keeps running while they change. */
export function FeedFilters({
  translate,
  severity,
  subject,
  onSeverityChange,
  onSubjectChange,
}: FeedFiltersProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <FilterGroup
        label={translate("events.severity")}
        values={SEVERITY_FILTERS}
        current={severity}
        onChange={onSeverityChange}
        labelOf={(value) =>
          value === "all" ? translate("common.all") : translate(`severity.${value}`)
        }
      />
      <FilterGroup
        label={translate("events.subject")}
        values={SUBJECT_FILTERS}
        current={subject}
        onChange={onSubjectChange}
        labelOf={(value) =>
          value === "all" ? translate("common.all") : translate(`events.${value}`)
        }
      />
    </div>
  );
}
