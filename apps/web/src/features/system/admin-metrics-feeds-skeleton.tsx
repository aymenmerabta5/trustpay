import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { SkeletonCard } from "@/features/system/admin-placeholder-skeletons";

/** Metrics dashboard section placeholder. */
export function AdminMetricsFeedsSkeleton(): React.JSX.Element {
  return (
    <>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <SkeletonCard
          header={
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-4 w-52 max-w-full" />
              </div>
              <Skeleton className="h-4 w-16 shrink-0" />
            </div>
          }
        >
          <div className="divide-y divide-border">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex items-start gap-3 py-3">
                <Skeleton className="mt-0.5 size-8 shrink-0 rounded-lg" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Skeleton className="h-5 w-14 rounded-full" />
                    <Skeleton className="h-3 w-16" />
                  </div>
                  <Skeleton className="h-4 w-32 max-w-full" />
                  <Skeleton className="h-3 w-48 max-w-full" />
                </div>
                <Skeleton className="h-3 w-12 shrink-0" />
              </div>
            ))}
          </div>
        </SkeletonCard>
        <SkeletonCard
          header={
            <>
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-4 w-52 max-w-full" />
            </>
          }
        >
          <div className="divide-y divide-border">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex items-start gap-3 py-3">
                <Skeleton className="mt-0.5 size-8 shrink-0 rounded-lg" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Skeleton className="h-4 w-36 max-w-full" />
                  <Skeleton className="h-3 w-48 max-w-full" />
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-3 w-12" />
                </div>
              </div>
            ))}
          </div>
        </SkeletonCard>
      </div>
    </>
  );
}
