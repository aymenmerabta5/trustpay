import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteSkeletonFrame } from "@/features/system/route-skeleton-frame";
import {
  InvoiceRowSkeleton,
  PayoutRowSkeleton,
  ProductRowSkeleton,
  WorkspaceCard,
  WorkspaceCardHeader,
} from "@/features/system/merchant-skeleton-parts";

function MerchantWorkspaceSkeleton({
  productRows,
  invoiceRows,
  payoutRows,
}: {
  productRows: number;
  invoiceRows: number;
  payoutRows: number;
}): React.JSX.Element {
  return (
    <RouteSkeletonFrame className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <Skeleton className="h-9 w-48 max-w-full" />
          <Skeleton className="h-4 w-full max-w-[65ch]" />
        </header>

        <WorkspaceCard>
          <div className="flex flex-col gap-2 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-col gap-1">
                <Skeleton className="h-6 w-56 max-w-full" />
                <Skeleton className="h-4 w-80 max-w-full" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
          </div>
          <div className="flex flex-col gap-3 p-5 pt-0 sm:p-6 sm:pt-0">
            <Skeleton className="h-4 w-64 max-w-full" />
            <Skeleton className="h-9 w-28" />
          </div>
        </WorkspaceCard>

        <WorkspaceCard>
          <WorkspaceCardHeader />
          <div className="p-5 pt-0 sm:p-6 sm:pt-0">
            <ul>
              {Array.from({ length: productRows }).map((_, index) => (
                <ProductRowSkeleton key={index} />
              ))}
            </ul>
          </div>
        </WorkspaceCard>

        <WorkspaceCard>
          <WorkspaceCardHeader />
          <div className="p-5 pt-0 sm:p-6 sm:pt-0">
            <ul>
              {Array.from({ length: invoiceRows }).map((_, index) => (
                <InvoiceRowSkeleton key={index} />
              ))}
            </ul>
          </div>
        </WorkspaceCard>

        <WorkspaceCard>
          <WorkspaceCardHeader />
          <div className="p-5 pt-0 sm:p-6 sm:pt-0">
            <ul>
              {Array.from({ length: payoutRows }).map((_, index) => (
                <PayoutRowSkeleton key={index} />
              ))}
            </ul>
          </div>
        </WorkspaceCard>
      </div>
    </RouteSkeletonFrame>
  );
}

/** `/merchant` workspace (profile, products, invoices, payouts) while its queries settle. */
export function MerchantRouteSkeleton(): React.JSX.Element {
  return <MerchantWorkspaceSkeleton productRows={2} invoiceRows={2} payoutRows={2} />;
}

/** `/merchant/products` workspace with the products section emphasized while its queries settle. */
export function MerchantProductsRouteSkeleton(): React.JSX.Element {
  return <MerchantWorkspaceSkeleton productRows={3} invoiceRows={1} payoutRows={1} />;
}
