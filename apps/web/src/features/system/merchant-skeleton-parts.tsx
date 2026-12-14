import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";

/** Card shell matching the merchant workspace cards. */
export function WorkspaceCard({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <section className="rounded-lg border bg-card">{children}</section>;
}

/** Card header with a title, description, and trailing action button. */
export function WorkspaceCardHeader(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-6 w-40 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="h-9 w-24" />
      </div>
    </div>
  );
}

/** One product list entry: name, price, payment link, and row actions. */
export function ProductRowSkeleton(): React.JSX.Element {
  return (
    <li className="flex flex-col gap-3 border-b py-4 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="h-3 w-56 max-w-full" />
        </div>
        <div className="flex flex-col items-end gap-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-48 max-w-full" />
        <Skeleton className="h-8 w-16" />
      </div>
      <Skeleton className="h-3 w-64 max-w-full" />
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-8 w-24" />
      </div>
    </li>
  );
}

/** One invoice list entry: number, payer, totals, status, and row actions. */
export function InvoiceRowSkeleton(): React.JSX.Element {
  return (
    <li className="flex flex-col gap-2 border-b py-4 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-52 max-w-full" />
          <Skeleton className="h-3 w-40 max-w-full" />
        </div>
        <div className="flex flex-col items-end gap-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </div>
      <Skeleton className="h-3 w-64 max-w-full" />
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-16" />
      </div>
    </li>
  );
}

/** One payout entry: date and net amount. */
export function PayoutRowSkeleton(): React.JSX.Element {
  return (
    <li className="flex items-center justify-between gap-2 border-b py-3 last:border-b-0">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-4 w-24" />
    </li>
  );
}
