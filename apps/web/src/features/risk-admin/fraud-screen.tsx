"use client";

import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DisputeMetricsPanel } from "./components/dispute-metrics";
import { FraudInsights } from "./components/fraud-insights";
import { FraudMetricsView } from "./components/fraud-metrics";
import { FraudQueue } from "./components/fraud-queue";
import { LockPanel } from "./components/lock-panel";
import { ModelQueue } from "./components/model-queue";
import { ModelReviewPanel } from "./components/model-review-panel";
import { MonitoringDashboard } from "./components/monitoring-dashboard";
import { PaymentScorer } from "./components/payment-scorer";
import { ReviewPanel } from "./components/review-panel";
import { useAccountLock } from "./use-account-lock";
import { useAnalystQueue } from "./use-analyst-queue";
import { useDisputeMetrics } from "./use-dispute-metrics";
import { useFraudAnalytics } from "./use-fraud-analytics";
import { useFraudMetrics } from "./use-fraud-metrics";
import { useFraudQueue } from "./use-fraud-queue";
import { useFraudScorer } from "./use-fraud-scorer";
import { useMonitoringActions } from "./mutations";
import { useFraudModelsQuery, useRiskMonitoringOverviewQuery } from "./queries";
import { useRiskTranslations } from "./use-risk-translations";

/** /admin/fraud — risk alerts, the QR model console and the analyst queue. */
export function FraudScreen(): React.JSX.Element {
  const translate = useRiskTranslations();
  const fraud = useFraudQueue();
  const lock = useAccountLock();
  const analytics = useFraudAnalytics();
  const scorer = useFraudScorer();
  const analyst = useAnalystQueue();
  const metrics = useFraudMetrics();
  const disputeMetrics = useDisputeMetrics();
  const monitoringOverview = useRiskMonitoringOverviewQuery();
  const fraudModels = useFraudModelsQuery();
  const monitoringActions = useMonitoringActions();
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col items-start gap-3">
        <Badge variant="secondary" className="bg-brand-soft text-brand">
          {fraud.translate("common.simulated")}
        </Badge>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {fraud.translate("fraud.title")}
          </h1>
          <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            {fraud.translate("fraud.description")}
          </p>
        </div>
      </header>
      <Tabs defaultValue="alerts">
        <TabsList>
          <TabsTrigger value="alerts">{translate("console.tabs.alerts")}</TabsTrigger>
          <TabsTrigger value="scorer">{translate("console.tabs.scorer")}</TabsTrigger>
          <TabsTrigger value="queue">{translate("console.tabs.queue")}</TabsTrigger>
          <TabsTrigger value="metrics">{translate("console.tabs.metrics")}</TabsTrigger>
          <TabsTrigger value="monitoring">{translate("console.tabs.monitoring")}</TabsTrigger>
        </TabsList>
        <TabsContent value="alerts" className="flex flex-col gap-6">
          <FraudInsights {...analytics} />
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <FraudQueue
              items={fraud.items}
              selectedId={fraud.selected?.id ?? null}
              isLoading={fraud.isLoading}
              loadErrorText={fraud.loadErrorText}
              translate={fraud.translate}
              locale={fraud.locale}
              onSelect={(event) => fraud.selectEvent(event.id)}
              onRetry={fraud.retry}
            />
            <div className="flex flex-col gap-6">
              <ReviewPanel {...fraud} />
              <LockPanel {...lock} />
            </div>
          </div>
        </TabsContent>
        <TabsContent value="scorer">
          <PaymentScorer {...scorer} />
        </TabsContent>
        <TabsContent
          value="queue"
          className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px]"
        >
          <ModelQueue
            items={analyst.items}
            selectedId={analyst.selected?.id ?? null}
            isLoading={analyst.isLoading}
            loadErrorText={analyst.loadErrorText}
            filters={analyst.filters}
            translate={analyst.translate}
            locale={analyst.locale}
            onFilterChange={analyst.setFilters}
            onSelect={(item) => analyst.selectItem(item.id)}
            onRetry={analyst.retry}
          />
          <ModelReviewPanel {...analyst} />
        </TabsContent>
        <TabsContent value="metrics" className="flex flex-col gap-6">
          <FraudMetricsView {...metrics} />
          <DisputeMetricsPanel {...disputeMetrics} />
        </TabsContent>
        <TabsContent value="monitoring">
          <MonitoringDashboard
            translate={translate}
            snapshot={monitoringOverview.data?.latest ?? null}
            alerts={monitoringOverview.data?.openAlerts ?? []}
            models={fraudModels.data ?? []}
            failsafeEvents={monitoringOverview.data?.recentFailsafe ?? []}
            verification={monitoringActions.verification}
            pending={monitoringActions.pending}
            onRun={() => {
              void monitoringActions.runDrift();
            }}
            onAcknowledge={(alertId) => {
              void monitoringActions.acknowledgeAlert(alertId);
            }}
            onActivate={(modelId) => {
              void monitoringActions.activateModel(modelId);
            }}
            onShadow={(modelId) => {
              void monitoringActions.startShadow(modelId);
            }}
            onRollback={() => {
              void monitoringActions.rollback();
            }}
            onVerify={() => {
              void monitoringActions.verifyChains();
            }}
          />
        </TabsContent>
      </Tabs>
    </main>
  );
}
