import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";
import { SkeletonCard } from "@/features/system/admin-placeholder-skeletons";

/** /admin/lab while the attack-lab scenarios, verdict, and run feeds read. */
export function AdminLabRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-8 w-56 max-w-full sm:h-9" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-9 w-28" />
          ))}
        </div>
      </div>
      <section>
        <Skeleton className="mb-3 h-6 w-40" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 10 }).map((_, index) => (
            <div key={index} className="rounded-lg border bg-card">
              <div className="flex items-start justify-between gap-2 p-5 sm:p-6">
                <Skeleton className="h-5 w-32 max-w-full" />
                <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
              </div>
              <div className="flex flex-col gap-3 p-5 pt-0 sm:p-6 sm:pt-0">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-4/5" />
                <div className="flex flex-wrap gap-2">
                  <Skeleton className="h-8 w-16" />
                  <Skeleton className="h-8 w-24" />
                  <Skeleton className="h-8 w-20" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
      <SkeletonCard
        header={
          <>
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-1">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-5 w-24 max-w-full" />
            </div>
          ))}
        </div>
      </SkeletonCard>
      {[0, 1, 2].map((index) => (
        <SkeletonCard
          key={index}
          header={
            <>
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </>
          }
        >
          <div className="flex flex-col gap-2">
            {Array.from({ length: 3 }).map((_, row) => (
              <Skeleton key={row} className="h-10 w-full rounded-md" />
            ))}
          </div>
        </SkeletonCard>
      ))}
    </RouteSkeletonFrame>
  );
}
