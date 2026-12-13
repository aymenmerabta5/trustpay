import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** Sign-in and sign-up while their form controllers mount. */
export function AuthRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="flex min-h-[calc(100dvh-4rem)] items-center justify-center bg-background px-5 py-12 sm:px-8">
      <div className="flex w-full max-w-[430px] flex-col gap-5">
        <Skeleton className="h-5 w-24" />
        <div className="space-y-2">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </div>
        <div className="space-y-4">
          {[0, 1].map((index) => (
            <div key={index} className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
          <Skeleton className="h-10 w-full" />
        </div>
        <Skeleton className="mx-auto h-3 w-full max-w-[48ch]" />
      </div>
    </RouteSkeletonFrame>
  );
}

/** Recovery and email-verification cards before their request state resolves. */
export function RecoveryRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="flex min-h-[calc(100dvh-4rem)] items-start justify-center bg-background px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex w-full max-w-[440px] flex-col gap-8">
        <Skeleton className="h-5 w-24" />
        <div className="space-y-2">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </div>
        <div className="space-y-4">
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-full" />
          </div>
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-10 w-full" />
        </div>
        <Skeleton className="h-4 w-40" />
      </div>
    </RouteSkeletonFrame>
  );
}

/** The two-factor challenge while its form controller mounts. */
export function TwoFactorRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="flex min-h-[calc(100dvh-4rem)] items-start justify-center bg-background px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex w-full max-w-[440px] flex-col gap-8">
        <Skeleton className="h-5 w-24" />
        <div className="space-y-3">
          <Skeleton className="h-5 w-32 rounded-full" />
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </div>
        <div className="space-y-5">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <div className="flex gap-2">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-12" />
              ))}
            </div>
          </div>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-9 w-40" />
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}

/** The profile summary before the request principal is read. */
export function ProfileRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-5 py-8 sm:px-8 lg:py-10">
      <div className="space-y-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-4 w-full max-w-[60ch]" />
      </div>
      <section className="rounded-lg border bg-card">
        <div className="flex items-center gap-4 p-5 sm:p-6">
          <Skeleton className="size-14 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-6 w-48 max-w-full" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
        </div>
        <div className="space-y-5 border-t p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>
      </section>
      <div className="flex flex-wrap gap-2">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-9 w-28" />
        ))}
      </div>
    </RouteSkeletonFrame>
  );
}
