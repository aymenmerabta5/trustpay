import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/**
 * Magic-link and email-verification requests before their form state
 * resolves: kicker, heading, description, one email field, submit, and the
 * sign-in link under a divider.
 */
export function RecoveryRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="flex min-h-[calc(100svh-4rem)] items-start justify-center bg-background px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex w-full max-w-[440px] flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </div>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-10 w-full" />
          </div>
          <Skeleton className="h-10 w-full" />
        </div>
        <div className="border-t border-border/70 pt-5">
          <Skeleton className="h-4 w-28" />
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}

/**
 * Forgot-password request before its form state resolves: back link, heading,
 * description, one email field with a hint, submit, and a footer with the
 * sign-in and sign-up links.
 */
export function ForgotPasswordRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="flex min-h-[calc(100svh-4rem)] items-start justify-center bg-background px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex w-full max-w-[440px] flex-col gap-8">
        <Skeleton className="h-5 w-28" />
        <div className="flex flex-col">
          <div className="flex flex-col gap-2 pb-6">
            <Skeleton className="h-8 w-64 max-w-full" />
            <Skeleton className="h-4 w-full max-w-[60ch]" />
          </div>
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-64 max-w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="mt-6 flex flex-wrap justify-between gap-3 border-t border-border/70 pt-5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-28" />
          </div>
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}

/**
 * Reset-password form before its token and form state resolve: heading,
 * description, two password fields, submit, and the back-to-sign-in footer.
 */
export function ResetPasswordRouteSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="flex min-h-[calc(100svh-4rem)] items-start justify-center bg-background px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex w-full max-w-[440px] flex-col gap-8">
        <div className="flex flex-col">
          <div className="flex flex-col gap-2 pb-6">
            <Skeleton className="h-8 w-56 max-w-full" />
            <Skeleton className="h-4 w-full max-w-[60ch]" />
          </div>
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-6">
              {[0, 1].map((field) => (
                <div key={field} className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-56 max-w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ))}
            </div>
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="mt-6 border-t border-border/70 pt-5">
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}
