import { getTranslations } from "next-intl/server";
import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";

/** Route-level fallback while the guarded Mission Control page resolves. */
export default async function RiskLoading(): Promise<React.JSX.Element> {
  const t = await getTranslations("riskControl");
  return (
    <main
      aria-busy="true"
      className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10"
    >
      <p role="status" className="sr-only">
        {t("common.loading")}
      </p>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-5 w-full max-w-xl" />
      </div>
      <Skeleton className="h-11 w-full max-w-2xl" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-28 w-full" />
        ))}
      </div>
      <Skeleton className="h-64 w-full" />
    </main>
  );
}
