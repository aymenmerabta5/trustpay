import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** Developer settings (/settings/developer): API key and webhook cards inside the settings shell. */
export function SettingsDeveloperRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame>
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
        <div className="grid items-start gap-6 xl:grid-cols-2">
          {[0, 1].map((card) => (
            <section key={card} className="rounded-lg border bg-card">
              <div className="flex flex-col gap-2 p-5 sm:p-6">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-full max-w-sm" />
              </div>
              <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
                {Array.from({ length: card === 0 ? 2 : 3 }).map((_, field) => (
                  <div key={field} className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                ))}
                <Skeleton className="h-9 w-full" />
                <div className="flex flex-col gap-3">
                  {[0, 1, 2].map((row) => (
                    <div
                      key={row}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                    >
                      <Skeleton className="h-4 w-40 max-w-full" />
                      <Skeleton className="h-7 w-20" />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}

/** Statements settings (/settings/statements): export form and monthly statement list. */
export function SettingsStatementsRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame>
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="grid gap-4 sm:grid-cols-3">
              {[0, 1, 2].map((field) => (
                <div key={field} className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
            <Skeleton className="h-9 w-full" />
          </div>
        </section>
        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-36" />
          </div>
          <div className="flex flex-col gap-2 p-5 pt-0 sm:p-6 sm:pt-0">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
              >
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-36" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
