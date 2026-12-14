import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** The agent conversation shell while the session and transcript load. */
export function AgentRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex min-w-0 flex-col gap-7">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-5 w-20 rounded-sm" />
            <Skeleton className="h-5 w-24 rounded-sm" />
          </div>
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
          <section className="min-w-0 rounded-lg border bg-card">
            <div className="flex flex-col gap-2 p-5 sm:p-6">
              <Skeleton className="h-6 w-44 max-w-full" />
              <Skeleton className="h-4 w-full max-w-[60ch]" />
            </div>
            <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
              <div className="flex flex-col gap-3">
                <Skeleton className="h-3 w-24" />
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <div
                      key={index}
                      className="flex items-start gap-3 rounded-lg border bg-card p-3.5"
                    >
                      <Skeleton className="size-8 shrink-0 rounded-md" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <Skeleton className="h-4 w-28 max-w-full" />
                        <Skeleton className="h-3 w-full" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="min-h-64 max-h-[52svh] overflow-hidden p-3">
                <div className="flex flex-col gap-3">
                  {[0, 1].map((index) => (
                    <div key={index} className="flex flex-col gap-2">
                      <Skeleton className="h-3 w-20" />
                      <Skeleton className="h-14 w-full max-w-md rounded-lg" />
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-24" />
                <div className="flex gap-3">
                  <Skeleton className="h-10 min-w-0 flex-1" />
                  <Skeleton className="h-10 w-20 shrink-0" />
                </div>
              </div>
            </div>
          </section>
          <aside className="flex flex-col gap-4">
            <section className="rounded-lg border bg-card">
              <div className="flex flex-col gap-2 p-5 sm:p-6">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-full max-w-xs" />
              </div>
              <div className="flex flex-col gap-2 p-5 pt-0 sm:p-6 sm:pt-0">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
                  >
                    <Skeleton className="h-4 w-24 max-w-full" />
                    <Skeleton className="size-4 shrink-0 rounded-sm" />
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
