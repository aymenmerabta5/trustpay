import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";
import { SkeletonCard } from "@/features/system/admin-placeholder-skeletons";

/** /admin/fraud while the held/challenged queue and review panels read. */
export function AdminFraudRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col items-start gap-3">
        <Skeleton className="h-5 w-24 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-56 max-w-full sm:h-9" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <SkeletonCard header={<Skeleton className="h-6 w-40" />}>
          <ul className="flex flex-col divide-y divide-border">
            {Array.from({ length: 5 }).map((_, index) => (
              <li key={index} className="flex flex-wrap items-center gap-3 px-2 py-3">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="ms-auto h-3 w-16" />
              </li>
            ))}
          </ul>
        </SkeletonCard>
        <div className="flex flex-col gap-6">
          <SkeletonCard
            header={
              <>
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </>
            }
          >
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                {Array.from({ length: 5 }).map((_, index) => (
                  <div key={index} className="contents">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-4 w-28" />
                  </div>
                ))}
              </div>
              <Skeleton className="h-20 w-full" />
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-9 w-20" />
                <Skeleton className="h-9 w-20" />
                <Skeleton className="h-9 w-24" />
              </div>
            </div>
          </SkeletonCard>
          <SkeletonCard
            header={
              <>
                <Skeleton className="h-6 w-28" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </>
            }
          >
            <div className="flex flex-col gap-5">
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-9 w-20" />
                <Skeleton className="h-9 w-24" />
              </div>
            </div>
          </SkeletonCard>
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
