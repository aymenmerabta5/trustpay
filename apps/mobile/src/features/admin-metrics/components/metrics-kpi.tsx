import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import type { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { formatOverviewAmount } from "../model";
import type { AdminOverview } from "../queries";

type Translate = ReturnType<typeof useAdminNativeT>;

function Kpi({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}): React.JSX.Element {
  return (
    <View className="min-w-[45%] flex-1 gap-1 rounded-xl border border-border bg-card p-3">
      <Text className="text-xs uppercase text-muted-foreground">{label}</Text>
      <Text className="text-lg font-semibold">{value}</Text>
      <Text className="text-xs text-muted-foreground">{hint}</Text>
    </View>
  );
}

/** The eight operations KPIs: money, counts, risk and support backlog. */
export function MetricsKpiGrid({
  data,
  payments,
  currency,
  locale,
  t,
}: {
  data: AdminOverview;
  payments: number;
  currency: string;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  const numbers = new Intl.NumberFormat(locale);
  return (
    <View className="flex-row flex-wrap gap-2">
      <Kpi
        label={t("metrics.kpis.volume")}
        value={formatOverviewAmount(data.metrics.totalVolumeMinor, currency, locale)}
        hint={t("metrics.kpis.volumeHint")}
      />
      <Kpi
        label={t("metrics.kpis.fees")}
        value={formatOverviewAmount(data.metrics.feesCollectedMinor, currency, locale)}
        hint={t("metrics.kpis.feesHint")}
      />
      <Kpi
        label={t("metrics.kpis.payments")}
        value={numbers.format(payments)}
        hint={t("metrics.kpis.paymentsHint")}
      />
      <Kpi
        label={t("metrics.kpis.fraud")}
        value={numbers.format(data.risk.challenge + data.risk.hold + data.risk.block)}
        hint={t("metrics.kpis.fraudHint")}
      />
      <Kpi
        label={t("metrics.kpis.activeUsers")}
        value={numbers.format(data.metrics.activeUsers)}
        hint={t("metrics.kpis.activeUsersHint")}
      />
      <Kpi
        label={t("metrics.kpis.wallets")}
        value={numbers.format(data.metrics.walletsCount)}
        hint={t("metrics.kpis.walletsHint")}
      />
      <Kpi
        label={t("metrics.kpis.openDisputes")}
        value={numbers.format(data.metrics.openDisputes)}
        hint={t("metrics.kpis.openDisputesHint")}
      />
      <Kpi
        label={t("metrics.kpis.pendingReview")}
        value={numbers.format(data.risk.pendingReview)}
        hint={t("metrics.kpis.pendingReviewHint")}
      />
    </View>
  );
}
