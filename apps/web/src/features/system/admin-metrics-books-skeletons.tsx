import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { SkeletonCard } from "@/features/system/admin-placeholder-skeletons";

/** Metrics dashboard section placeholder. */
export function AdminMetricsBooksSkeleton(): React.JSX.Element {
  return (
    <>
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-3">
        <SkeletonCard
          header={
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-4 w-48 max-w-full" />
              </div>
              <Skeleton className="h-4 w-16 shrink-0" />
            </div>
          }
        >
          <div className="flex flex-col gap-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-3 w-14 shrink-0" />
                </div>
                <Skeleton className="h-1.5 w-full rounded-full" />
                <Skeleton className="h-3 w-40 max-w-full" />
              </div>
            ))}
          </div>
        </SkeletonCard>
        <SkeletonCard
          header={
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-4 w-48 max-w-full" />
              </div>
              <Skeleton className="h-4 w-16 shrink-0" />
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <Skeleton className="h-7 w-14" />
              <Skeleton className="h-3 w-12" />
            </div>
            <Skeleton className="h-2.5 w-full rounded-full" />
            <div className="grid grid-cols-2 gap-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-3 w-10 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </SkeletonCard>
        <SkeletonCard
          header={
            <>
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-4 w-52 max-w-full" />
            </>
          }
        >
          <div className="divide-y divide-border">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Skeleton className="h-5 w-12 rounded-full" />
                  <Skeleton className="h-4 w-28 max-w-full" />
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-3 w-16" />
                </div>
              </div>
            ))}
          </div>
        </SkeletonCard>
      </div>
      <SkeletonCard
        header={
          <>
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <div className="hidden gap-4 px-3 pb-2 sm:grid sm:grid-cols-[72px_repeat(4,minmax(0,1fr))]">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-3 w-16" />
            ))}
          </div>
          <div className="divide-y divide-border">
            {Array.from({ length: 3 }).map((_, row) => (
              <div
                key={row}
                className="grid grid-cols-2 gap-4 rounded-lg p-3 sm:grid-cols-[72px_repeat(4,minmax(0,1fr))] sm:items-center"
              >
                <div className="col-span-2 sm:col-span-1">
                  <Skeleton className="h-5 w-14 rounded-full" />
                </div>
                {Array.from({ length: 4 }).map((_, metric) => (
                  <div key={metric} className="min-w-0">
                    <Skeleton className="h-3 w-14" />
                    <Skeleton className="mt-1 h-4 w-20 max-w-full" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </SkeletonCard>
    </>
  );
}
