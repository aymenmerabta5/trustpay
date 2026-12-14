import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** /request/[token] while the shared payment request is fetched. */
export function RequestTokenRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-52 max-w-full" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>

      <section className="rounded-lg border bg-card">
        <div className="p-5 sm:p-6">
          <Skeleton className="h-5 w-40" />
        </div>
        <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
          <Skeleton className="h-6 w-24 rounded-full" />
          <dl className="grid gap-2 sm:grid-cols-2">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="space-y-1">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>
      </section>
    </RouteSkeletonFrame>
  );
}
