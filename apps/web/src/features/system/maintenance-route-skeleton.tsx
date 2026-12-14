import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** Maintenance (/maintenance): status notice and collapsed administrator access form. */
export function MaintenanceRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex min-h-[calc(100svh-4rem)] w-full max-w-lg flex-col items-start gap-3 px-5 py-10 text-start sm:px-8 sm:py-14">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-9 w-56 max-w-full" />
      <div className="flex w-full max-w-[60ch] flex-col gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <div className="mt-5 w-full rounded-lg border border-border/70 bg-card">
        <div className="flex items-center px-5 py-4">
          <Skeleton className="h-4 w-48 max-w-full" />
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
