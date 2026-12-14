import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";
import { SkeletonCard } from "@/features/system/admin-placeholder-skeletons";

/** /admin/disputes while the moderation queue and selected dispute read. */
export function AdminDisputesRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </div>
      <SkeletonCard header={<Skeleton className="h-6 w-40" />}>
        <ul className="flex flex-col divide-y divide-border">
          {Array.from({ length: 4 }).map((_, index) => (
            <li key={index} className="flex flex-wrap items-center gap-2 py-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </li>
          ))}
        </ul>
      </SkeletonCard>
      <SkeletonCard header={<Skeleton className="h-6 w-48" />}>
        <div className="flex flex-col gap-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="space-y-1">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-4 w-32 max-w-full" />
              </div>
            ))}
          </div>
          <Skeleton className="h-3 w-full max-w-md" />
          <Skeleton className="h-8 w-28" />
        </div>
      </SkeletonCard>
      <SkeletonCard header={<Skeleton className="h-6 w-32" />}>
        <div className="flex flex-col gap-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="flex flex-col gap-1">
              <Skeleton className="h-3 w-40" />
              <Skeleton className="h-4 w-full" />
            </div>
          ))}
        </div>
      </SkeletonCard>
      <SkeletonCard header={<Skeleton className="h-6 w-36" />}>
        <div className="flex flex-col gap-4">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-20 w-full" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
      </SkeletonCard>
    </RouteSkeletonFrame>
  );
}
