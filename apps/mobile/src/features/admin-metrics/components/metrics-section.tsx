import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import {
  EmptyState,
  LoadingBlock,
  LoadError,
  SectionHeading,
} from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { useAdminMetrics } from "../use-admin-metrics";
import { MetricsControls } from "./metrics-controls";
import { MetricsKpiGrid } from "./metrics-kpi";
import { DisputePipelinePanel, RiskMixPanel, TopRulesPanel } from "./metrics-panels";
import { CurrencyBookPanel } from "./metrics-currency-book-panel";
import { SystemWalletsPanel } from "./metrics-system-wallets-panel";
import { TrendPanel } from "./metrics-trend-panel";
import { OperationsFeed } from "./metrics-feed-panels";

export type MetricsSectionTarget = "fraud" | "rules" | "disputes";

/** Operations overview: filters, states, KPIs and the analytics panels. */
export function MetricsSection({
  t,
  locale,
  model,
  onOpenSection,
}: {
  t: AdminNativeTranslate;
  locale: string;
  model: ReturnType<typeof useAdminMetrics>;
  onOpenSection?: (target: MetricsSectionTarget) => void;
}): React.JSX.Element {
  const data = model.data;
  const currency = data?.currency ?? model.currency;
  const currencyCodes = model.currencies.includes(currency)
    ? model.currencies
    : [currency, ...model.currencies];
  const currencyOptions = currencyCodes.map((code) => ({ value: code, label: code }));

  return (
    <View className="gap-4">
      <SectionHeading
        badge={t("metrics.badge")}
        title={t("metrics.title")}
        description={t("metrics.description")}
      />
      <MetricsControls
        t={t}
        locale={locale}
        days={model.days}
        currency={currency}
        currencyOptions={currencyOptions}
        updatedAt={model.generatedAt}
        fetching={model.fetching}
        onDaysChange={model.setDays}
        onCurrencyChange={model.setCurrency}
        onRefresh={model.retry}
      />

      {model.pending ? <LoadingBlock label={t("metrics.loading")} /> : null}
      {model.staleError ? (
        <Text accessibilityRole="alert" className="text-xs text-muted-foreground">
          {t("metrics.errorDescription")}
        </Text>
      ) : null}
      {model.error && !data ? (
        <LoadError
          title={t("metrics.errorTitle")}
          message={t("metrics.errorDescription")}
          retryLabel={t("metrics.retry")}
          pending={model.fetching}
          onRetry={model.retry}
        />
      ) : null}
      {!data && !model.pending && !model.error ? (
        <EmptyState title={t("metrics.emptyTitle")} description={t("metrics.emptyDescription")} />
      ) : null}

      {data ? (
        <View className="gap-4">
          <MetricsKpiGrid
            data={data}
            payments={model.payments}
            currency={currency}
            locale={locale}
            t={t}
          />
          <RiskMixPanel data={data} t={t} />
          <DisputePipelinePanel
            data={data}
            t={t}
            onOpenDisputes={onOpenSection ? () => onOpenSection("disputes") : undefined}
          />
          <TopRulesPanel
            data={data}
            t={t}
            onManageRules={onOpenSection ? () => onOpenSection("rules") : undefined}
          />
          <TrendPanel data={data} locale={locale} t={t} />
          <CurrencyBookPanel data={data} locale={locale} t={t} />
          <SystemWalletsPanel data={data} locale={locale} t={t} />
          <OperationsFeed
            data={data}
            locale={locale}
            t={t}
            onOpenFraud={onOpenSection ? () => onOpenSection("fraud") : undefined}
          />
        </View>
      ) : null}
    </View>
  );
}
