import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminMetricsBooksSkeleton } from "@/features/system/admin-metrics-books-skeletons";
import { AdminMetricsFeedsSkeleton } from "@/features/system/admin-metrics-feeds-skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";
import { SkeletonCard } from "@/features/system/admin-placeholder-skeletons";

/** /admin/metrics while the overview header, KPIs, charts, books and feeds read. */
export function AdminMetricsRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <header className="flex flex-col gap-5">
          <div className="flex flex-col items-start gap-3">
            <Skeleton className="h-5 w-24 rounded-full" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-8 w-56 max-w-full sm:h-9" />
              <Skeleton className="h-4 w-full max-w-[65ch]" />
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <Skeleton className="h-3 w-14" />
                <div className="inline-flex rounded-lg border border-border p-1">
                  {Array.from({ length: 3 }).map((_, index) => (
                    <Skeleton key={index} className="h-8 w-12 rounded-md" />
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-10 w-28" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-9 w-24" />
            </div>
          </div>
        </header>
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="min-w-0 rounded-xl border border-border bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="size-9 shrink-0 rounded-lg" />
                </div>
                <Skeleton className="mt-4 h-7 w-28 max-w-full" />
                <Skeleton className="mt-2 h-3 w-4/5" />
              </div>
            ))}
          </div>
          <div className="grid min-w-0 gap-6 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              <SkeletonCard
                header={
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-6 w-40" />
                      <Skeleton className="h-4 w-64 max-w-full" />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {Array.from({ length: 3 }).map((_, index) => (
                        <Skeleton key={index} className="h-3 w-16" />
                      ))}
                    </div>
                  </div>
                }
              >
                <Skeleton className="h-72 w-full" />
              </SkeletonCard>
            </div>
            <SkeletonCard
              header={
                <>
                  <Skeleton className="h-6 w-32" />
                  <Skeleton className="h-4 w-48 max-w-full" />
                </>
              }
            >
              <div className="flex flex-col gap-4">
                <Skeleton className="mx-auto h-44 w-44 max-w-full rounded-full" />
                <div className="grid grid-cols-2 gap-2">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-4 w-full" />
                  ))}
                </div>
              </div>
            </SkeletonCard>
          </div>
          <AdminMetricsBooksSkeleton />
          <AdminMetricsFeedsSkeleton />
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
