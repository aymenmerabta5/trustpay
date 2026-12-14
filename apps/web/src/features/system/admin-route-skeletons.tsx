import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** Admin tables and filters while their request reads settle. */
export function AdminRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-9 w-44" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-9 w-36" />
        </div>
        <section className="overflow-hidden rounded-lg border bg-card">
          <div className="space-y-3 p-5 sm:p-6">
            {Array.from({ length: 5 }).map((_, index) => (
              <div
                key={index}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-border/60 pb-3 last:border-0"
              >
                <div className="space-y-2">
                  <Skeleton className="h-4 w-40 max-w-full" />
                  <Skeleton className="h-3 w-56 max-w-full" />
                </div>
                <Skeleton className="h-8 w-24" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}

/** The `/admin` link hub while its navigation entries render. */
export function AdminHubRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <header className="rounded-2xl border border-border bg-card p-6 sm:p-8">
          <div className="flex max-w-[65ch] flex-col gap-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-8 w-44 max-w-full sm:h-9" />
            <Skeleton className="h-4 w-full max-w-[65ch]" />
          </div>
        </header>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 7 }).map((_, index) => (
            <li
              key={index}
              className="flex min-h-36 flex-col justify-between gap-5 rounded-xl border border-border bg-card p-5"
            >
              <Skeleton className="size-10 rounded-lg" />
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-4 w-32 max-w-full" />
                  <Skeleton className="size-4 shrink-0 rounded-sm" />
                </div>
                <Skeleton className="mt-2 h-3.5 w-full max-w-xs" />
              </div>
            </li>
          ))}
        </ul>
        <div className="border-t border-border pt-4">
          <Skeleton className="h-3 w-full max-w-md" />
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
