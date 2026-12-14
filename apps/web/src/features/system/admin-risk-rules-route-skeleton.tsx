import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";
import { SkeletonCard } from "@/features/system/admin-placeholder-skeletons";

/** /admin/risk-rules while the rule list, editor, and blacklist read. */
export function AdminRiskRulesRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col items-start gap-3">
        <Skeleton className="h-5 w-24 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-52 max-w-full sm:h-9" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <SkeletonCard header={<Skeleton className="h-6 w-36" />}>
          <ul className="flex flex-col divide-y divide-border">
            {Array.from({ length: 4 }).map((_, index) => (
              <li key={index} className="flex flex-wrap items-center gap-3 px-2 py-3">
                <div className="flex min-w-52 flex-col gap-1">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-3 w-48" />
                <span className="ms-auto flex items-center gap-2">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-8 w-16" />
                </span>
              </li>
            ))}
          </ul>
        </SkeletonCard>
        <SkeletonCard header={<Skeleton className="h-6 w-32" />}>
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
            </div>
            <Skeleton className="h-9 w-28" />
          </div>
        </SkeletonCard>
        <SkeletonCard
          header={
            <>
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </>
          }
        >
          <div className="flex flex-col gap-5">
            <ul className="flex flex-col divide-y divide-border">
              {Array.from({ length: 3 }).map((_, index) => (
                <li key={index} className="flex flex-wrap items-center gap-3 px-2 py-2.5">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="ms-auto h-8 w-20" />
                </li>
              ))}
            </ul>
            <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
              <div className="space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
            </div>
            <Skeleton className="h-9 w-24" />
          </div>
        </SkeletonCard>
      </div>
    </RouteSkeletonFrame>
  );
}
