import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** The agent conversation shell while the session and transcript load. */
export function AgentRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="rounded-2xl border bg-card p-5 sm:p-8">
          <div className="flex items-start gap-4">
            <Skeleton className="size-10 shrink-0 rounded-2xl sm:size-12" />
            <div className="w-full space-y-3">
              <Skeleton className="h-8 w-48 max-w-full" />
              <Skeleton className="h-4 w-full max-w-[65ch]" />
            </div>
          </div>
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className="flex h-[min(70svh,44rem)] min-h-[32rem] min-w-0 flex-col overflow-hidden rounded-2xl border bg-card">
            <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-5 w-24 rounded-full" />
            </div>
            <div className="flex-1 space-y-4 p-6">
              <Skeleton className="mx-auto size-10 rounded-2xl sm:size-11" />
              <Skeleton className="mx-auto h-5 w-64 max-w-full" />
              <Skeleton className="mx-auto h-4 w-full max-w-md" />
              <div className="grid gap-2 pt-4 sm:grid-cols-2">
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
              </div>
            </div>
            <div className="border-t p-4">
              <Skeleton className="h-11 w-full rounded-2xl" />
            </div>
          </section>
          <aside className="hidden rounded-2xl border bg-card p-5 lg:block">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="mt-2 h-4 w-full" />
            <div className="mt-4 space-y-3">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          </aside>
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
