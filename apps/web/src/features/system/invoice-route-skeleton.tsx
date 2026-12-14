import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** /invoices/[id] while the invoice summary and download action load. */
export function InvoiceRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-3xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <Skeleton className="h-9 w-40 max-w-full" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </header>

        <section className="rounded-lg border border-border bg-card">
          <div className="p-5 sm:p-6">
            <Skeleton className="h-6 w-36 max-w-full" />
          </div>
          <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
            <Skeleton className="h-5 w-20 rounded-full" />
            <div className="grid gap-2 sm:grid-cols-2">
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="space-y-1">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-4 w-28 max-w-full" />
                </div>
              ))}
            </div>
            <Skeleton className="h-10 w-32" />
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
