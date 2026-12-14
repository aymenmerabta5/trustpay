import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** `/wallet` while balances, bank accounts, holds, and recent activity load. */
export function WalletRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>

      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-28" />
        <Skeleton className="h-9 w-28" />
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="rounded-lg border bg-card p-5 sm:p-6">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="mt-1.5 h-4 w-24" />
            <Skeleton className="mt-4 h-7 w-32 max-w-full" />
            <Skeleton className="mt-2 h-4 w-full max-w-sm" />
          </div>
        ))}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="rounded-lg border bg-card">
          <div className="flex items-start justify-between gap-3 p-5 sm:p-6">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48 max-w-full" />
            </div>
            <Skeleton className="h-8 w-20" />
          </div>
          <div className="flex flex-col gap-3 p-5 pt-0 sm:p-6 sm:pt-0">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 last:border-0"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Skeleton className="h-4 w-36 max-w-full" />
                  <Skeleton className="h-3 w-48 max-w-full" />
                </div>
                <Skeleton className="h-8 w-20" />
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-48 max-w-full" />
          </div>
          <div className="flex flex-col gap-3 p-5 pt-0 sm:p-6 sm:pt-0">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3 last:border-0"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Skeleton className="h-4 w-36 max-w-full" />
                  <Skeleton className="h-3 w-48 max-w-full" />
                </div>
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="rounded-lg border bg-card">
        <div className="flex flex-col gap-2 p-5 sm:p-6">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <div className="flex flex-col p-5 pt-0 sm:p-6 sm:pt-0">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border py-3 last:border-0"
            >
              <div className="flex min-w-0 flex-col gap-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-36" />
              </div>
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </section>
    </RouteSkeletonFrame>
  );
}
