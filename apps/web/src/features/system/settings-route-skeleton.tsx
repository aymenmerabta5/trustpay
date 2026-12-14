import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** Account settings before the profile, security, and session reads settle. */
export function SettingsRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame>
      <div className="flex min-w-0 flex-col gap-6">
        <section className="grid gap-0 overflow-hidden rounded-lg border bg-card xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="flex flex-col gap-2 border-b border-border/70 bg-muted/20 p-5 sm:p-6 xl:border-b-0 xl:border-e">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <div className="flex min-w-0 flex-col gap-5 p-5 sm:p-6">
            <div className="flex max-w-xl flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-9 w-full" />
              </div>
              <Skeleton className="h-9 w-32" />
            </div>
          </div>
        </section>
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <section className="rounded-lg border bg-card">
            <div className="flex flex-col gap-2 p-5 sm:p-6">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-full max-w-md" />
            </div>
            <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
              <div className="flex flex-col gap-5">
                {[0, 1].map((field) => (
                  <div key={field} className="flex flex-col gap-2">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                ))}
                <Skeleton className="h-9 w-32" />
              </div>
            </div>
          </section>
          <section className="rounded-lg border bg-card">
            <div className="flex flex-col gap-2 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-5 w-14 rounded-sm" />
              </div>
              <Skeleton className="h-4 w-full max-w-md" />
            </div>
            <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
              <Skeleton className="h-4 w-full max-w-sm" />
              <div className="flex flex-col gap-2">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-9 w-full" />
              </div>
              <Skeleton className="h-9 w-28" />
            </div>
          </section>
        </div>
        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-9 w-full" />
              </div>
              <Skeleton className="h-9 w-32" />
            </div>
            <Skeleton className="h-24 w-full" />
          </div>
        </section>
        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="flex flex-col gap-4 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-8 w-36" />
            </div>
            <div className="divide-y rounded-lg border">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center justify-between gap-4 p-4">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-8 w-20" />
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="rounded-lg border bg-card">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="flex flex-col gap-6 p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="flex max-w-xl flex-col gap-5">
              {[0, 1].map((field) => (
                <div key={field} className="flex flex-col gap-2">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
              <div className="flex items-center gap-2">
                <Skeleton className="size-4 rounded-sm" />
                <Skeleton className="h-3.5 w-16" />
              </div>
              <Skeleton className="h-9 w-32" />
            </div>
            <Skeleton className="h-24 w-full" />
          </div>
        </section>
        <section className="flex flex-col gap-0 rounded-lg border border-destructive/20 bg-card md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="flex flex-wrap items-center gap-3 p-5 pt-0 sm:p-6 sm:pt-0 md:shrink-0 md:pt-6">
            <Skeleton className="h-9 w-32" />
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
