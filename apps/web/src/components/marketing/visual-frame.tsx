import type * as React from "react";

export function VisualFrame({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <div className="rounded-lg border border-border bg-background/70 p-4">{children}</div>;
}
