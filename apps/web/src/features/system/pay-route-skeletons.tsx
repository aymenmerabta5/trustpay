import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** The payment-link workspace at `/pay` while links, sessions, and QR state load. */
export function PayRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>

      <section className="rounded-lg border bg-card">
        <div className="space-y-2 p-5 sm:p-6">
          <Skeleton className="h-5 w-40" />
        </div>
        <div className="flex flex-col gap-5 p-5 pt-0 sm:p-6 sm:pt-0">
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-20 w-full" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-5 w-36 self-center" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-9 w-28" />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Skeleton className="h-6 w-32" />
        {[0, 1].map((index) => (
          <div key={index} className="rounded-lg border bg-card">
            <div className="flex flex-col gap-3 p-5 pt-4 sm:p-6 sm:pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-5 w-44 max-w-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <div className="space-y-1.5">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-full max-w-xs" />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-8 w-20" />
                <Skeleton className="h-8 w-24" />
              </div>
            </div>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <Skeleton className="h-6 w-40" />
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-36" />
            </div>
          ))}
        </div>
      </section>
    </RouteSkeletonFrame>
  );
}

/** The hosted payment page at `/pay/[token]` while the link and session state load. */
export function PayLinkRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>

      <section className="rounded-lg border bg-card">
        <div className="space-y-2 p-5 sm:p-6">
          <Skeleton className="h-6 w-56 max-w-full" />
        </div>
        <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
          <dl className="grid gap-2 sm:grid-cols-2">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="space-y-1.5">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-4 w-28" />
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-3 w-56 max-w-full" />
            </div>
            <Skeleton className="h-10 w-32" />
          </div>
        </div>
      </section>
    </RouteSkeletonFrame>
  );
}
