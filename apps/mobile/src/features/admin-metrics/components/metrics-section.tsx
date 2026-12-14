import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import {
  EmptyState,
  LoadingBlock,
  LoadError,
  SectionHeading,
} from "@/features/admin-users/components/admin-ui";
import { OptionChips } from "@/features/admin-users/components/option-chips";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { ADMIN_RANGES, formatOverviewAmount, type AdminRange } from "../model";
import type { useAdminMetrics } from "../use-admin-metrics";
import { DisputePipelinePanel, RiskMixPanel, TopRulesPanel } from "./metrics-panels";
import { CurrencyBookPanel, SystemWalletsPanel, TrendPanel } from "./metrics-money-panels";
import { OperationsFeed } from "./metrics-feed-panels";

function Kpi({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View className="min-w-[45%] flex-1 gap-1 rounded-xl border border-border bg-card p-3">
      <Text className="text-xs uppercase text-muted-foreground">{label}</Text>
      <Text className="text-lg font-semibold">{value}</Text>
    </View>
  );
}

export function MetricsSection({
  t,
  locale,
  model,
}: {
  t: AdminNativeTranslate;
  locale: string;
  model: ReturnType<typeof useAdminMetrics>;
}): React.JSX.Element {
  const data = model.data;
  const currency = data?.currency ?? model.currency;
  const numbers = new Intl.NumberFormat(locale);
  const periodOptions = ADMIN_RANGES.map((days) => ({
    value: String(days),
    label: t(days === 7 ? "metrics.days7" : days === 30 ? "metrics.days30" : "metrics.days90"),
  }));
  const currencyOptions = model.currencies.map((code) => ({ value: code, label: code }));

  return (
    <View className="gap-4">
      <SectionHeading title={t("metrics.title")} description={t("metrics.description")} />
      <OptionChips
        label={t("metrics.period")}
        options={periodOptions}
        value={String(model.days)}
        onChange={(value) => model.setDays(Number(value) as AdminRange)}
      />
      {currencyOptions.length > 0 ? (
        <OptionChips
          label={t("metrics.currency")}
          options={currencyOptions}
          value={currency}
          onChange={model.setCurrency}
        />
      ) : null}
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        disabled={model.fetching}
        isLoading={model.fetching}
        onPress={model.retry}
      >
        {t("metrics.refresh")}
      </Button>

      {model.pending ? <LoadingBlock label={t("metrics.loading")} /> : null}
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
          <View className="flex-row flex-wrap gap-2">
            <Kpi
              label={t("metrics.kpis.volume")}
              value={formatOverviewAmount(data.metrics.totalVolumeMinor, currency, locale)}
            />
            <Kpi
              label={t("metrics.kpis.fees")}
              value={formatOverviewAmount(data.metrics.feesCollectedMinor, currency, locale)}
            />
            <Kpi label={t("metrics.kpis.payments")} value={numbers.format(model.payments)} />
            <Kpi
              label={t("metrics.kpis.fraud")}
              value={numbers.format(data.risk.challenge + data.risk.hold + data.risk.block)}
            />
            <Kpi
              label={t("metrics.kpis.activeUsers")}
              value={numbers.format(data.metrics.activeUsers)}
            />
            <Kpi
              label={t("metrics.kpis.wallets")}
              value={numbers.format(data.metrics.walletsCount)}
            />
            <Kpi
              label={t("metrics.kpis.openDisputes")}
              value={numbers.format(data.metrics.openDisputes)}
            />
            <Kpi
              label={t("metrics.kpis.pendingReview")}
              value={numbers.format(data.risk.pendingReview)}
            />
          </View>
          <RiskMixPanel data={data} t={t} />
          <DisputePipelinePanel data={data} t={t} />
          <TopRulesPanel data={data} t={t} />
          <TrendPanel data={data} locale={locale} t={t} />
          <CurrencyBookPanel data={data} locale={locale} t={t} />
          <SystemWalletsPanel data={data} locale={locale} t={t} />
          <OperationsFeed data={data} locale={locale} t={t} />
        </View>
      ) : null}
    </View>
  );
}
