import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/**
 * Sign-in and sign-up while their form controllers mount: the AuthFrame
 * two-column layout with the form column and the ledger illustration aside.
 */
export function AuthRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="min-h-[calc(100svh-4rem)] bg-background">
      <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-10 sm:px-8 sm:py-14 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-center lg:gap-10 lg:py-16 xl:gap-16">
        <div className="mx-auto flex w-full max-w-[27rem] flex-col lg:mx-0">
          <Skeleton className="h-5 w-28" />
          <div className="mt-8 flex flex-col sm:mt-10">
            <div className="flex flex-col gap-2.5">
              <Skeleton className="h-10 w-52 max-w-full" />
              <Skeleton className="h-4 w-full max-w-[38ch]" />
            </div>

            <div className="mt-7 flex flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
              <Skeleton className="h-10 w-full" />
            </div>

            <div className="my-6 flex items-center gap-3">
              <Skeleton className="h-px flex-1" />
              <Skeleton className="h-3 w-6" />
              <Skeleton className="h-px flex-1" />
            </div>

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-5">
                {[0, 1].map((field) => (
                  <div key={field} className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ))}
              </div>
              <div className="-mt-1 flex justify-end">
                <Skeleton className="h-4 w-32" />
              </div>
              <Skeleton className="mt-1 h-11 w-full" />
              <div className="flex items-start gap-2">
                <Skeleton className="mt-0.5 size-3.5 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-3 border-t border-border/70 pt-6">
              <Skeleton className="h-4 w-52 max-w-full" />
              <div className="flex items-center gap-3">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-3 w-px" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <div className="rounded-[1.75rem] bg-brand px-5 py-7 sm:px-8 sm:py-9 lg:px-9 lg:py-10">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-7 w-full max-w-[24ch]" />
              <Skeleton className="h-7 w-3/4 max-w-[24ch]" />
            </div>
            <div className="mt-3 flex flex-col gap-1.5">
              <Skeleton className="h-4 w-full max-w-[44ch]" />
              <Skeleton className="h-4 w-5/6 max-w-[44ch]" />
            </div>

            <div className="mt-7 rounded-xl border border-border bg-card sm:mt-8">
              <div className="px-5 pb-4 pt-5">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton className="h-3 w-28" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <Skeleton className="mt-4 h-3 w-16" />
                <Skeleton className="mt-1 h-8 w-40 max-w-full" />
                <div className="mt-5 hidden grid-cols-3 gap-2 sm:grid">
                  {[0, 1, 2].map((currency) => (
                    <div
                      key={currency}
                      className="rounded-lg border border-border bg-background/60 px-2.5 py-2"
                    >
                      <Skeleton className="h-3 w-8" />
                      <Skeleton className="mt-1 h-3 w-full" />
                    </div>
                  ))}
                </div>
              </div>
              <div className="hidden border-t border-border sm:block">
                {[0, 1, 2].map((entry) => (
                  <div
                    key={entry}
                    className="flex items-center gap-3 border-b border-border/60 px-5 py-2.5 last:border-b-0"
                  >
                    <Skeleton className="size-7 shrink-0 rounded-full" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <Skeleton className="h-3 w-24" />
                      <Skeleton className="h-3 w-16" />
                    </div>
                    <Skeleton className="h-3 w-14 shrink-0" />
                  </div>
                ))}
              </div>
              <div className="flex items-start gap-2 border-t border-dashed border-border bg-muted/40 px-5 py-3">
                <Skeleton className="mt-0.5 size-3.5 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
