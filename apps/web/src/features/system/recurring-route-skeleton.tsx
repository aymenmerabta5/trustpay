import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/**
 * `/recurring`: the create-recurring form card, the subscription list, and the
 * refund review queue while their lifecycle queries resolve.
 */
export function RecurringRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-44 max-w-full" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>
      <section className="rounded-lg border bg-card">
        <div className="p-6">
          <Skeleton className="h-6 w-40" />
        </div>
        <div className="flex flex-col gap-4 p-6 pt-0">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
      </section>
      {[0, 1].map((index) => (
        <section key={index} className="rounded-lg border bg-card">
          <div className="p-6">
            <Skeleton className="h-6 w-36" />
          </div>
          <div className="flex flex-col gap-4 p-6 pt-0">
            <article className="flex flex-col gap-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-4 w-28" />
                </div>
                <div className="space-y-1">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-4 w-28" />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-8 w-20" />
                <Skeleton className="h-8 w-20" />
              </div>
            </article>
          </div>
        </section>
      ))}
    </RouteSkeletonFrame>
  );
}
