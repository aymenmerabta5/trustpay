import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** /admin/users while the identity-scoped user list is read. */
export function AdminUsersRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-52 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-32 self-start" />
      </div>
      <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,24rem)_1fr]">
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-3 w-56 max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:col-start-2 sm:row-start-2 sm:self-start">
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="grid grid-cols-[minmax(12rem,1fr)_6rem_6rem_10rem] gap-4 border-b px-4 py-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-4 w-full" />
          ))}
        </div>
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="grid grid-cols-[minmax(12rem,1fr)_6rem_6rem_10rem] items-center gap-4 border-b border-border/60 px-4 py-4 last:border-0"
          >
            <div className="flex min-w-0 flex-col gap-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-52" />
            </div>
            <Skeleton className="h-5 w-14" />
            <Skeleton className="h-5 w-16" />
            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:justify-end">
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-8 w-16" />
            </div>
          </div>
        ))}
        <div className="mt-4 px-4 pb-4">
          <Skeleton className="h-3 w-44 max-w-full" />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-3 w-32" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-20" />
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}

/** /admin/users/create while the create-user form mounts. */
export function AdminUserCreateRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
        <Skeleton className="h-8 w-28 self-start" />
      </div>
      <div className="w-full max-w-2xl">
        <section className="rounded-lg border bg-card">
          <div className="space-y-2 p-5 sm:p-6">
            <Skeleton className="h-6 w-44 max-w-full" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="flex flex-col gap-6 p-5 pt-0 sm:p-6 sm:pt-0">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
            ))}
            <Skeleton className="h-9 w-32" />
          </div>
        </section>
      </div>
    </RouteSkeletonFrame>
  );
}
