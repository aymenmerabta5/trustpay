"use client";

import type * as React from "react";
import { EVIDENCE_LABELS } from "./labels";

export interface PayloadDiffRow {
  key: string;
  before: unknown;
  after: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The action payload is an opaque record; a real diff exists only when the
 * proposal carried `before`/`after` objects. Never invent a diff.
 */
export function payloadDiff(payload: Record<string, unknown>): PayloadDiffRow[] {
  const before = isRecord(payload.before) ? payload.before : null;
  const after = isRecord(payload.after) ? payload.after : null;
  if (!before && !after) return [];
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys]
    .filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]))
    .sort((left, right) => left.localeCompare(right))
    .map((key) => ({ key, before: before?.[key], after: after?.[key] }));
}

export function PayloadDiff({
  payload,
  label,
}: {
  payload: Record<string, unknown>;
  label: string;
}): React.JSX.Element | null {
  const diff = payloadDiff(payload);
  if (diff.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <span>{EVIDENCE_LABELS.before}</span>
        <span>{EVIDENCE_LABELS.after}</span>
      </div>
      <dl className="divide-y divide-border rounded-md border border-border">
        {diff.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 p-2 text-xs"
          >
            <dt className="col-span-2 font-mono font-medium" dir="ltr">
              {row.key}
            </dt>
            <dd className="min-w-0">
              <code dir="ltr" className="break-all">
                {JSON.stringify(row.before ?? null)}
              </code>
            </dd>
            <dd className="min-w-0">
              <code dir="ltr" className="break-all">
                {JSON.stringify(row.after ?? null)}
              </code>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
