import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { MarketingSectionsSkeleton } from "@/features/system/marketing-loading-sections";

export function LoadingScreen(): React.JSX.Element {
  return (
    <main aria-busy="true" className="min-h-[100dvh] bg-background text-foreground">
      <div aria-hidden="true" className="mx-auto max-w-6xl px-5 sm:px-8 lg:px-10">
        <section className="grid items-center gap-12 pb-14 pt-10 sm:pt-14 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14 lg:pb-20 lg:pt-20">
          <div className="flex min-w-0 flex-col items-start">
            <Skeleton className="h-6 w-40 rounded-full" />
            <div className="mt-6 w-full space-y-3">
              <Skeleton className="h-12 w-full max-w-xl sm:h-14" />
              <Skeleton className="h-12 w-4/5 max-w-md sm:h-14" />
            </div>
            <div className="mt-6 w-full space-y-2">
              <Skeleton className="h-4 w-full max-w-xl" />
              <Skeleton className="h-4 w-5/6 max-w-lg" />
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Skeleton className="h-11 w-36" />
              <Skeleton className="h-11 w-32" />
            </div>
            <Skeleton className="mt-5 h-3 w-48 max-w-full" />
          </div>
          <div className="mx-auto w-full max-w-[500px]">
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Skeleton className="size-8 shrink-0 rounded-lg" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
              </div>
              <div className="px-5 pt-5 sm:px-6">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="mt-2 h-10 w-40 max-w-full sm:h-12" />
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((index) => (
                    <Skeleton key={index} className="h-12 rounded-lg" />
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((index) => (
                    <Skeleton key={index} className="h-14 rounded-lg" />
                  ))}
                </div>
              </div>
              <div className="mt-5 space-y-3 border-t border-border px-5 py-4 sm:px-6">
                {[0, 1, 2].map((index) => (
                  <div key={index} className="flex items-center gap-3">
                    <Skeleton className="size-8 shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className="h-3 w-24" />
                      <Skeleton className="h-3 w-16" />
                    </div>
                    <Skeleton className="h-3 w-14 shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-border py-6 sm:py-7">
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 sm:gap-x-8">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="min-w-0 space-y-2">
                <Skeleton className="h-4 w-24 max-w-full" />
                <Skeleton className="h-3 w-full" />
              </div>
            ))}
          </div>
        </section>

        <MarketingSectionsSkeleton />
      </div>
    </main>
  );
}
