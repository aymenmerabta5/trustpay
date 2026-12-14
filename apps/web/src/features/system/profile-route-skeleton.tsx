import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/**
 * The profile summary before the request principal is read, followed by the
 * identity, KYC, and security cards.
 */
export function ProfileRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame>
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-5 py-8 sm:px-8 lg:py-10">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
        <section className="rounded-lg border bg-card">
          <div className="flex items-center gap-4 p-5 sm:p-6">
            <Skeleton className="size-14 shrink-0 rounded-2xl" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-6 w-48 max-w-full" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
          </div>
          <div className="flex flex-col gap-5 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="grid gap-4 sm:grid-cols-2">
              {[0, 1].map((item) => (
                <div key={item} className="flex flex-col gap-1">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-4 w-40 max-w-full" />
                </div>
              ))}
            </div>
            <Skeleton className="h-9 w-36" />
          </div>
        </section>
        <nav className="flex flex-wrap gap-2">
          {[0, 1].map((item) => (
            <Skeleton key={item} className="h-9 w-28" />
          ))}
        </nav>
      </div>

      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 pb-10">
        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full max-w-[65ch]" />
          </div>
          <div className="flex flex-col gap-5 p-5 pt-0 sm:p-6 sm:pt-0">
            {[0, 1, 2, 3].map((field) => (
              <div key={field} className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-48 max-w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-9 w-20" />
              <Skeleton className="h-9 w-28" />
            </div>
          </div>
        </section>

        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full max-w-[65ch]" />
          </div>
          <div className="flex flex-col gap-5 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <div className="flex max-w-xl flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-10 w-full" />
              </div>
              <Skeleton className="h-9 w-32" />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-28" />
              {[0, 1].map((row) => (
                <div
                  key={row}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
                >
                  <Skeleton className="h-4 min-w-0 flex-1" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-5 w-14 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full max-w-[65ch]" />
          </div>
          <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
            <div className="flex flex-col gap-2">
              {[0, 1].map((row) => (
                <div
                  key={row}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
                >
                  <Skeleton className="h-4 min-w-0 flex-1" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
