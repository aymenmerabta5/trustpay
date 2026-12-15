import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { RiskTranslate } from "../translations";

/**
 * Shaped placeholders for the C1 console. They mirror the panels they stand in
 * for (decision card, metric sections) so a pending read does not reflow the
 * page into a generic block.
 */

export function FraudDecisionSkeleton({
  translate,
}: {
  translate: RiskTranslate;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <span role="status" className="sr-only">
        {translate("common.loading")}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="h-6 w-32 rounded-full" />
        <Skeleton className="h-4 w-28" />
      </div>
      <Skeleton className="h-4 w-52" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

const METRIC_SECTIONS = [
  { tiles: 4, columns: "sm:grid-cols-4" },
  { tiles: 5, columns: "sm:grid-cols-4" },
  { tiles: 5, columns: "sm:grid-cols-3 lg:grid-cols-5" },
  { tiles: 4, columns: "sm:grid-cols-4" },
] as const;

export function FraudMetricsSkeleton({
  translate,
}: {
  translate: RiskTranslate;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span role="status" className="sr-only">
        {translate("common.loading")}
      </span>
      {METRIC_SECTIONS.map((section, sectionIndex) => (
        <section key={sectionIndex} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-32" />
          <dl className={`grid grid-cols-2 gap-3 ${section.columns}`}>
            {Array.from({ length: section.tiles }).map((_, tileIndex) => (
              <div key={tileIndex} className="rounded-lg border border-border bg-muted/30 p-3">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="mt-2 h-6 w-12" />
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
