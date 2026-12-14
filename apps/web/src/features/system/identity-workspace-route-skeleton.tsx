import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** Workspace settings (/settings/workspace): organizations, members, teams, and invitations. */
export function SettingsWorkspaceRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame>
      <div className="flex flex-col gap-6">
        <div>
          <Skeleton className="h-4 w-16" />
          <Skeleton className="mt-2 h-8 w-48 max-w-full" />
          <Skeleton className="mt-2 h-4 w-full max-w-[65ch]" />
        </div>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)]">
          <div className="flex flex-col gap-6">
            <section className="rounded-lg border bg-card">
              <div className="flex flex-col gap-2 p-5 sm:p-6">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-full max-w-sm" />
              </div>
              <div className="flex flex-col gap-3 p-5 pt-0 sm:p-6 sm:pt-0">
                {[0, 1].map((row) => (
                  <Skeleton key={row} className="h-14 w-full rounded-lg" />
                ))}
                <Skeleton className="h-px w-full" />
                {[0, 1].map((field) => (
                  <div key={field} className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                ))}
                <Skeleton className="h-9 w-full" />
              </div>
            </section>
          </div>
          <div className="flex flex-col gap-6">
            <section className="rounded-lg border bg-card">
              <div className="flex items-center justify-between gap-3 p-5 sm:p-6">
                <div className="flex min-w-0 flex-col gap-2">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-4 w-full max-w-xs" />
                </div>
                <Skeleton className="h-5 w-8 shrink-0 rounded-full" />
              </div>
              <div className="flex flex-col gap-2 p-5 pt-0 sm:p-6 sm:pt-0">
                {[0, 1, 2].map((row) => (
                  <Skeleton key={row} className="h-16 w-full rounded-lg" />
                ))}
              </div>
            </section>
            <section className="rounded-lg border bg-card">
              <div className="flex flex-col gap-2 p-5 sm:p-6">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-4 w-full max-w-sm" />
              </div>
              <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
                <div className="flex flex-wrap gap-2">
                  {[0, 1, 2].map((pill) => (
                    <Skeleton key={pill} className="h-8 w-20 rounded-lg" />
                  ))}
                </div>
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-9 w-full" />
                </div>
                <Skeleton className="h-9 w-full" />
                <div className="flex flex-col gap-3 border-t pt-4">
                  {[0, 1].map((row) => (
                    <Skeleton key={row} className="h-14 w-full rounded-lg" />
                  ))}
                </div>
              </div>
            </section>
            <section className="rounded-lg border bg-card">
              <div className="flex flex-col gap-2 p-5 sm:p-6">
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-4 w-full max-w-sm" />
              </div>
              <div className="flex flex-col gap-3 p-5 pt-0 sm:p-6 sm:pt-0">
                <div className="grid gap-3 sm:grid-cols-[1fr_9rem] sm:items-end">
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                </div>
                <Skeleton className="h-9 w-full sm:w-32" />
                {[0, 1].map((row) => (
                  <Skeleton key={row} className="h-16 w-full rounded-lg" />
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
