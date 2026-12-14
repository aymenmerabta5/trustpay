import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** /dashboard while the request identity and dashboard summary read. */
export function DashboardRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <section className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="flex min-w-0 flex-col gap-5">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="flex items-center gap-4">
                <Skeleton className="size-14 shrink-0 rounded-2xl" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-8 w-64 max-w-full" />
                  <Skeleton className="h-4 w-56 max-w-full" />
                </div>
              </div>
              <Skeleton className="h-4 w-full max-w-[60ch]" />
            </div>
            <div className="flex flex-wrap gap-2 lg:max-w-72 lg:justify-end">
              <Skeleton className="h-11 w-28" />
              <Skeleton className="h-11 w-28" />
              <Skeleton className="h-11 w-24" />
            </div>
          </div>
        </section>

        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-2">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <Skeleton className="h-5 w-14 rounded-full" />
                  <Skeleton className="h-4 w-16" />
                </div>
                <div className="mt-5 space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-8 w-32 max-w-full" />
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-3 w-16" />
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className="min-w-0 rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
              <div className="space-y-2">
                <Skeleton className="h-6 w-36" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-9 w-24" />
                <Skeleton className="h-9 w-44 rounded-lg" />
              </div>
            </div>
            <div className="p-5 pt-0 sm:p-6 sm:pt-0">
              <Skeleton className="h-64 w-full" />
            </div>
          </section>
          <section className="rounded-xl border border-border bg-card p-6">
            <Skeleton className="size-11 rounded-xl" />
            <div className="mt-5 space-y-2">
              <Skeleton className="h-6 w-40 max-w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
            <Skeleton className="mt-5 h-9 w-32" />
          </section>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className="min-w-0 rounded-lg border border-border bg-card">
            <div className="flex items-start justify-between gap-4 p-5 sm:p-6">
              <div className="space-y-2">
                <Skeleton className="h-6 w-36" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
              <Skeleton className="h-4 w-16 shrink-0" />
            </div>
            <div className="space-y-2 p-5 pt-0 sm:p-6 sm:pt-0">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="flex items-center gap-3 py-2">
                  <Skeleton className="size-9 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-32 max-w-full" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-4 w-20 shrink-0" />
                </div>
              ))}
            </div>
          </section>
          <section className="min-w-0 rounded-lg border border-border bg-card">
            <div className="space-y-2 p-5 sm:p-6">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
            <div className="grid gap-2 p-5 pt-0 sm:grid-cols-2 sm:p-6 sm:pt-0">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <div key={index} className="flex min-w-0 items-start gap-3 p-3">
                  <Skeleton className="size-9 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-20 max-w-full" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between gap-4 p-6">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="size-4 shrink-0" />
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
