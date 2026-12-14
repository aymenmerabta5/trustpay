import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** /send while the transfer form and history queries mount. */
export function SendRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>

      <section className="rounded-lg border bg-card">
        <div className="p-5 sm:p-6">
          <Skeleton className="h-5 w-32" />
        </div>
        <div className="flex flex-col gap-6 p-5 pt-0 sm:p-6 sm:pt-0">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-20 w-full" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="size-4" />
            <Skeleton className="h-4 w-40" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Skeleton className="h-6 w-32" />
        {[0, 1].map((index) => (
          <div
            key={index}
            className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-5 py-4"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full" />
            {index === 0 ? <Skeleton className="h-8 w-20" /> : null}
          </div>
        ))}
      </section>
    </RouteSkeletonFrame>
  );
}

/** /request while the request form and outgoing/incoming lists load. */
export function RequestRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>

      <section className="rounded-lg border bg-card">
        <div className="p-5 sm:p-6">
          <Skeleton className="h-5 w-36" />
        </div>
        <div className="flex flex-col gap-6 p-5 pt-0 sm:p-6 sm:pt-0">
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-20 w-full" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
      </section>

      {[0, 1].map((section) => (
        <section key={section} className="flex flex-col gap-3">
          <Skeleton className="h-6 w-40" />
          {[0, 1].map((index) => (
            <div
              key={index}
              className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-5 py-4"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-56 max-w-full" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
              {index === 0 ? <Skeleton className="h-8 w-20" /> : null}
              {section === 1 && index === 0 ? <Skeleton className="h-8 w-16" /> : null}
            </div>
          ))}
        </section>
      ))}
    </RouteSkeletonFrame>
  );
}
