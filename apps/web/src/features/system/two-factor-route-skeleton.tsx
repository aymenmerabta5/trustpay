import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/**
 * The two-factor challenge while its form controller mounts: back link, badge
 * and heading, one full-width OTP input, the trust-device checkbox, submit,
 * the backup-code toggle, and the card footer above the security note.
 */
export function TwoFactorRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="flex min-h-[calc(100svh-4rem)] items-start justify-center bg-background px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex w-full max-w-[440px] flex-col gap-8">
        <Skeleton className="h-5 w-28" />
        <div className="flex flex-col">
          <div className="flex flex-col gap-3 pb-6">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-4 w-44 max-w-full" />
            </div>
            <Skeleton className="h-8 w-48 max-w-full" />
            <Skeleton className="h-4 w-full max-w-[60ch]" />
          </div>
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-3 w-52 max-w-full" />
              </div>
              <div className="flex items-start gap-2">
                <Skeleton className="mt-0.5 size-4 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-full max-w-sm" />
                </div>
              </div>
            </div>
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-9 w-40" />
          </div>
          <div className="mt-6 flex flex-wrap gap-3 border-t border-border/70 pt-5">
            <Skeleton className="h-4 w-24" />
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-[48ch] flex-col items-center gap-1">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-3/4" />
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
