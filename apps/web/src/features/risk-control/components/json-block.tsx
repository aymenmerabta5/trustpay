"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

export interface JsonBlockProps {
  label: string;
  value: unknown;
  emptyLabel?: string;
  className?: string;
}

/** Read-only evidence. JSON stays LTR even in an RTL page; only its frame mirrors. */
export function JsonBlock({
  label,
  value,
  emptyLabel,
  className,
}: JsonBlockProps): React.JSX.Element {
  const isEmpty =
    value === null ||
    value === undefined ||
    (typeof value === "object" && value !== null && Object.keys(value).length === 0);
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      {isEmpty ? (
        <span className="text-sm text-muted-foreground">{emptyLabel ?? "—"}</span>
      ) : (
        <pre
          dir="ltr"
          tabIndex={0}
          className="max-h-64 overflow-auto rounded-md border border-border bg-muted/40 p-3 text-start text-xs leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </div>
  );
}
