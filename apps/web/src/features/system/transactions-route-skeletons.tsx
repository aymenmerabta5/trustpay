import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** `/transactions` while the filter card and history list load. */
export function TransactionsRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-4 w-full max-w-[65ch]" />
      </header>

      <section className="rounded-lg border bg-card">
        <div className="p-5 pb-0 sm:p-6 sm:pb-0">
          <Skeleton className="h-5 w-28" />
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      </section>

      <section>
        <ul>
          {Array.from({ length: 5 }).map((_, index) => (
            <li
              key={index}
              className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border py-3"
            >
              <div className="flex min-w-0 flex-col gap-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-36" />
              </div>
              <Skeleton className="h-4 w-20" />
            </li>
          ))}
        </ul>
      </section>
    </RouteSkeletonFrame>
  );
}

/** `/transactions/[id]` while the transaction summary and ledger entries load. */
export function TransactionDetailRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div>
        <Skeleton className="h-4 w-28" />
      </div>

      <section className="rounded-lg border bg-card">
        <div className="flex flex-col gap-2 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-7 w-40 max-w-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>

        <div className="flex flex-col gap-6 p-5 pt-0 sm:p-6 sm:pt-0">
          <dl className="grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex flex-col gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-6 w-28 max-w-full" />
              </div>
            ))}
          </dl>

          <div>
            <Skeleton className="mb-2 h-5 w-32" />
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] gap-4 border-b border-border pb-2">
                {[0, 1, 2, 3].map((cell) => (
                  <Skeleton key={cell} className="h-4 w-full" />
                ))}
              </div>
              {[0, 1, 2].map((row) => (
                <div
                  key={row}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] items-center gap-4 border-b border-border/60 pb-2 last:border-0"
                >
                  <Skeleton className="h-4 w-20 max-w-full" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-16 max-w-full" />
                  <Skeleton className="h-4 w-16 max-w-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </RouteSkeletonFrame>
  );
}
