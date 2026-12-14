import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";

/** Card-shaped placeholder matching Card/CardHeader/CardContent spacing. */
export function SkeletonCard({
  header,
  children,
}: {
  header: React.ReactNode;
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <section className="rounded-lg border bg-card">
      <div className="space-y-2 p-5 sm:p-6">{header}</div>
      {children ? <div className="p-5 pt-0 sm:p-6 sm:pt-0">{children}</div> : null}
    </section>
  );
}

/** Shared shape for the TrustPay shell placeholder screens. */
function AdminPlaceholderSkeleton(): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <div className="flex flex-col items-start gap-3">
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </div>
        <div className="flex min-h-40 flex-col items-center justify-center gap-5 rounded-lg border bg-card px-6 py-10 sm:py-14">
          <div className="flex max-w-sm flex-col items-center gap-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-64 max-w-full" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
        </div>
        <Skeleton className="h-3 w-64 max-w-full" />
        <div className="border-t pt-4">
          <Skeleton className="h-3 w-full max-w-md" />
        </div>
      </div>
    </RouteSkeletonFrame>
  );
}

/** /admin/audit while the TrustPay shell placeholder renders. */
export function AdminAuditRouteSkeleton(): React.JSX.Element {
  return <AdminPlaceholderSkeleton />;
}

/** /admin/metrics while the TrustPay shell placeholder renders. */
export function AdminMetricsRouteSkeleton(): React.JSX.Element {
  return <AdminPlaceholderSkeleton />;
}
