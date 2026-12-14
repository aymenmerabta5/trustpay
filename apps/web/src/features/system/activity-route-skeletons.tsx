import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/**
 * `/notifications`: the inbox header, composer card, and notification cards
 * before the request principal and inbox read settle.
 */
export function NotificationsRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-48 max-w-full" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <section className="rounded-lg border bg-card">
          <div className="p-6">
            <Skeleton className="h-6 w-32" />
          </div>
          <div className="flex flex-col gap-4 p-6 pt-0">
            {[0, 1].map((index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className={index === 0 ? "h-10 w-full" : "h-24 w-full"} />
              </div>
            ))}
            <Skeleton className="h-9 w-24" />
          </div>
        </section>
        <div className="flex min-w-0 flex-col gap-4">
          {[0, 1].map((index) => (
            <section key={index} className="rounded-lg border bg-card">
              <div className="space-y-3 p-4 sm:p-5">
                <Skeleton className="h-5 w-56 max-w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3 max-w-full" />
              </div>
              <div className="flex flex-wrap gap-2 px-4 pb-4 sm:px-5 sm:pb-5">
                <Skeleton className="h-8 w-20" />
                <Skeleton className="h-8 w-24" />
              </div>
            </section>
          ))}
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}

/**
 * `/jobs`: the enqueue and status cards (with their fields and action rows)
 * while the job workspace hooks mount.
 */
export function JobsRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-40 max-w-full" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className="rounded-lg border bg-card">
          <div className="p-6">
            <Skeleton className="h-6 w-32" />
          </div>
          <div className="flex flex-col gap-4 p-6 pt-0">
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-10 w-full" />
            </div>
            <Skeleton className="h-9 w-28" />
          </div>
        </section>
        <section className="rounded-lg border bg-card">
          <div className="p-6">
            <Skeleton className="h-6 w-28" />
          </div>
          <div className="flex flex-col gap-4 p-6 pt-0">
            <div className="space-y-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-9 w-24" />
            </div>
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
