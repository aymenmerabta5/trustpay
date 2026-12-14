import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** /disputes while the protection notice, open-dispute form, and dispute list mount. */
export function DisputesRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-3xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <Skeleton className="h-9 w-44 max-w-full" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </header>

        <div className="space-y-1 rounded-lg border border-border bg-muted/50 px-4 py-3.5">
          <Skeleton className="h-4 w-48 max-w-full" />
          <Skeleton className="h-4 w-full max-w-[60ch]" />
        </div>

        <section className="rounded-lg border border-border bg-card">
          <div className="p-5 sm:p-6">
            <Skeleton className="h-6 w-40 max-w-full" />
          </div>
          <div className="flex flex-col gap-6 p-5 pt-0 sm:p-6 sm:pt-0">
            {[0, 1].map((index) => (
              <div key={index} className="flex flex-col gap-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-24 w-full" />
            </div>
            <Skeleton className="h-10 w-32" />
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="p-5 sm:p-6">
            <Skeleton className="h-6 w-32 max-w-full" />
          </div>
          <div className="p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex flex-col divide-y divide-border">
              {[0, 1, 2].map((index) => (
                <div key={index} className="flex flex-wrap items-center gap-2 py-3">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-4 w-32 max-w-full" />
                  <Skeleton className="ms-auto h-3 w-16" />
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}

/** /disputes/[id] while the dispute summary, timeline, and contribution forms load. */
export function DisputeDetailRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-3xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-52 max-w-full" />
        </header>

        <section className="rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-center gap-2 p-5 sm:p-6">
            <Skeleton className="h-6 w-28 max-w-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="grid gap-2 sm:grid-cols-2">
              {[0, 1].map((index) => (
                <div key={index} className="space-y-1">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-4 w-32 max-w-full" />
                </div>
              ))}
            </div>
            <Skeleton className="h-4 w-full max-w-[55ch]" />
            <Skeleton className="h-9 w-32" />
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="p-5 sm:p-6">
            <Skeleton className="h-6 w-32 max-w-full" />
          </div>
          <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-3 w-32" />
                </div>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="p-5 sm:p-6">
            <Skeleton className="h-6 w-36 max-w-full" />
          </div>
          <div className="flex flex-col gap-6 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-24 w-full" />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-10 w-full" />
            </div>
            <Skeleton className="h-10 w-32" />
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="p-5 sm:p-6">
            <Skeleton className="h-6 w-36 max-w-full" />
          </div>
          <div className="flex flex-col gap-6 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-24 w-full" />
            </div>
            <Skeleton className="h-10 w-32" />
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
