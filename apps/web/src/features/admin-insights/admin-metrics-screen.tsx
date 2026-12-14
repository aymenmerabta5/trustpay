"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CurrencyBook } from "./components/currency-book";
import { DisputePipeline } from "./components/dispute-pipeline";
import { FraudMix } from "./components/fraud-mix";
import { KpiGrid } from "./components/kpi-grid";
import { OperationsFeed } from "./components/operations-feed";
import { OverviewHeader } from "./components/overview-header";
import { PerformanceChart } from "./components/performance-chart";
import { SystemWallets } from "./components/system-wallets";
import { TopRules } from "./components/top-rules";
import { useAdminOverview } from "./use-admin-overview";

function LoadingOverview(): React.JSX.Element {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-32 w-full rounded-xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-96 w-full rounded-xl lg:col-span-2" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    </div>
  );
}

function ErrorState({
  onRetry,
  description,
}: {
  onRetry: () => void;
  description: string;
}): React.JSX.Element {
  const t = useTranslations("adminInsights");
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-5" aria-hidden />
        </span>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">{t("errorTitle")}</h2>
          <p className="max-w-[50ch] text-sm leading-6 text-muted-foreground">{description}</p>
        </div>
        <Button type="button" onClick={onRetry}>
          {t("retry")}
        </Button>
      </CardContent>
    </Card>
  );
}

export function AdminMetricsScreen(): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const model = useAdminOverview();
  const data = model.data;
  const currencies = data?.currencies.map((row) => row.currency) ?? [];

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <OverviewHeader
          days={model.days}
          onDaysChange={model.setDays}
          currency={model.currency}
          currencies={currencies}
          onCurrencyChange={model.setCurrency}
          updatedAt={data?.generatedAt ?? null}
          fetching={model.fetching}
          onRefresh={model.retry}
        />
        {model.error && !data ? (
          <ErrorState onRetry={model.retry} description={t("errorDescription")} />
        ) : null}
        {!data && !model.error ? <LoadingOverview /> : null}
        {data ? (
          <div className="flex flex-col gap-6">
            {model.error ? (
              <p role="status" className="text-xs leading-5 text-muted-foreground">
                {t("errorDescription")}
              </p>
            ) : null}
            <KpiGrid data={data} />
            <div className="grid min-w-0 gap-6 lg:grid-cols-3">
              <PerformanceChart data={data} />
              <FraudMix data={data} />
            </div>
            <div className="grid min-w-0 items-start gap-6 lg:grid-cols-3">
              <TopRules data={data} />
              <DisputePipeline data={data} />
              <SystemWallets data={data} />
            </div>
            <CurrencyBook data={data} />
            <OperationsFeed data={data} />
          </div>
        ) : null}
      </div>
    </main>
  );
}
