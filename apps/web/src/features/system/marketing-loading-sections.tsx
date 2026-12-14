import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";

/** Below-the-fold marketing sections for the root loading fallback. */
export function MarketingSectionsSkeleton(): React.JSX.Element {
  return (
    <>
      <section className="py-16 sm:py-20 lg:py-24">
        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end md:gap-10">
          <Skeleton className="h-10 w-full max-w-md" />
          <Skeleton className="h-4 w-full max-w-sm md:w-64" />
        </div>
        <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-12">
          {[
            { span: "lg:col-span-7", visual: "h-44" },
            { span: "lg:col-span-5", visual: "h-44" },
            { span: "lg:col-span-4", visual: "h-32" },
            { span: "lg:col-span-4", visual: "h-32" },
            { span: "lg:col-span-4", visual: "h-32" },
          ].map((item, index) => (
            <div key={index} className={"flex flex-col bg-card p-6 sm:p-7 " + item.span}>
              <Skeleton className="h-5 w-40 max-w-full" />
              <Skeleton className="mt-2 h-4 w-full max-w-md" />
              <div className="mt-auto pt-6">
                <Skeleton className={"w-full rounded-xl " + item.visual} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-col gap-1 border-t border-border pt-5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-8">
          <Skeleton className="h-4 w-24 shrink-0" />
          <Skeleton className="h-4 w-full max-w-2xl" />
        </div>
      </section>

      <section className="border-t border-border py-16 sm:py-20 lg:py-24">
        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end md:gap-10">
          <Skeleton className="h-10 w-full max-w-md" />
          <Skeleton className="h-4 w-full max-w-sm md:w-64" />
        </div>
        <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="relative border-t border-border pt-6">
              <Skeleton className="absolute -top-3 start-0 size-6 rounded-full" />
              <Skeleton className="mt-2 h-4 w-28 max-w-full" />
              <div className="mt-2 space-y-2">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-4/5" />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="pb-16 sm:pb-20 lg:pb-24">
        <div className="overflow-hidden rounded-2xl bg-brand">
          <div className="grid gap-10 p-7 sm:p-10 lg:grid-cols-[1.25fr_0.75fr] lg:items-center lg:gap-14 lg:p-12">
            <div>
              <div className="space-y-3">
                <Skeleton className="h-10 w-full max-w-md" />
                <Skeleton className="h-10 w-3/4 max-w-sm" />
              </div>
              <div className="mt-4 space-y-2">
                <Skeleton className="h-4 w-full max-w-lg" />
                <Skeleton className="h-4 w-5/6 max-w-md" />
              </div>
              <div className="mt-7 flex flex-col items-start gap-2.5">
                <Skeleton className="h-11 w-40" />
                <Skeleton className="h-3 w-48 max-w-full" />
              </div>
            </div>
            <div className="rounded-xl bg-card p-5 sm:p-6">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-10 w-32 max-w-full" />
              <div className="mt-5 space-y-2.5 border-t border-border pt-4">
                {[0, 1].map((index) => (
                  <div key={index} className="flex items-center justify-between gap-3">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-3 w-16" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-border py-10 sm:py-12">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div className="max-w-sm">
            <Skeleton className="h-6 w-32" />
            <div className="mt-3 space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </div>
          {[0, 1].map((index) => (
            <div key={index}>
              <Skeleton className="h-3 w-20" />
              <div className="mt-3 space-y-2">
                {Array.from({ length: index === 0 ? 5 : 2 }).map((_, row) => (
                  <Skeleton key={row} className="h-3 w-24 max-w-full" />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-10 max-w-[90ch] space-y-2 border-t border-border pt-5">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-3/4" />
        </div>
      </footer>
    </>
  );
}
