import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** Account settings before the profile, security, and session reads settle. */
export function SettingsRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex min-w-0 flex-col gap-7">
        <div className="space-y-2">
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
        <nav className="flex flex-wrap items-center gap-2 border-b border-border/70 pb-3">
          <Skeleton className="h-9 w-20 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </nav>
        <section className="grid gap-0 overflow-hidden rounded-lg border bg-card xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="space-y-2 border-b border-border/70 bg-muted/20 p-5 sm:p-6 xl:border-b-0 xl:border-e">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <div className="flex flex-col gap-5 p-5 sm:p-6">
            <Skeleton className="h-10 w-full max-w-xl" />
            <Skeleton className="h-9 w-32" />
          </div>
        </section>
        <div className="grid items-start gap-6 xl:grid-cols-2">
          {[0, 1].map((index) => (
            <section key={index} className="rounded-lg border bg-card">
              <div className="space-y-2 p-5 sm:p-6">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-full max-w-sm" />
              </div>
              <div className="space-y-4 border-t p-5 sm:p-6">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-9 w-36" />
              </div>
            </section>
          ))}
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}

/** Billing plans, subscriptions, and history before their query resolves. */
export function BillingRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <Skeleton className="h-9 w-28" />
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <section key={index} className="rounded-lg border bg-card p-5 sm:p-6">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="mt-3 h-8 w-24" />
              <div className="mt-5 space-y-3">
                {Array.from({ length: 3 }).map((_, row) => (
                  <Skeleton key={row} className="h-4 w-full" />
                ))}
              </div>
              <Skeleton className="mt-6 h-9 w-full" />
            </section>
          ))}
        </div>
        <section className="rounded-lg border bg-card">
          <div className="space-y-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="space-y-3 border-t p-5 sm:p-6">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
