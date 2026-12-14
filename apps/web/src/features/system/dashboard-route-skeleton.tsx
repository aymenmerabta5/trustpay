import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** /dashboard while the request identity and dashboard summary read. */
export function DashboardRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-9 w-52 max-w-full" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <section className="min-w-0 overflow-hidden rounded-lg border bg-card lg:col-span-7">
            <div className="flex items-center justify-between gap-3 border-b px-6 py-4">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
            </div>
            <div className="space-y-7 p-6 sm:p-8">
              <div className="flex min-w-0 items-center gap-4">
                <Skeleton className="size-16 shrink-0 rounded-2xl" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-7 w-48 max-w-full" />
                  <Skeleton className="h-4 w-56 max-w-full" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-9 w-28" />
                <Skeleton className="h-9 w-24" />
              </div>
            </div>
          </section>
          <section className="min-w-0 rounded-lg border bg-card p-6 lg:col-span-5">
            <Skeleton className="mb-5 h-5 w-24" />
            <div className="flex min-h-20 items-center gap-3 py-4">
              <Skeleton className="size-10 shrink-0 rounded-lg" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="size-4 shrink-0" />
            </div>
          </section>
        </div>
        <section className="rounded-lg border bg-card">
          <div className="flex flex-row items-start justify-between gap-4 p-5 sm:p-6">
            <div className="space-y-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
            <Skeleton className="h-8 w-24 shrink-0" />
          </div>
          <div className="p-5 pt-0 sm:p-6 sm:pt-0">
            <Skeleton className="h-16 w-full" />
          </div>
        </section>
        <section className="rounded-lg border bg-card">
          <div className="flex items-center justify-between gap-4 p-6">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="size-4 shrink-0" />
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
