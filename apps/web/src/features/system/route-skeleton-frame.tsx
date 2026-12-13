import type * as React from "react";

/** Shared frame for route-shaped loading placeholders. */
export function RouteSkeletonFrame({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <main aria-busy="true" className={"min-w-0 " + (className ?? "")}>
      <div aria-hidden="true">{children}</div>
    </main>
  );
}
