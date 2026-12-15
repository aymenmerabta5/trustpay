import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import type { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { decisionVariant, percentOf, riskDecisionLabelKey } from "../model";
import type { AdminOverview } from "../queries";

type Translate = ReturnType<typeof useAdminNativeT>;

export function RiskMixPanel({
  data,
  t,
}: {
  data: AdminOverview;
  t: Translate;
}): React.JSX.Element {
  const rows = [
    { key: "allow", value: data.risk.allow },
    { key: "challenge", value: data.risk.challenge },
    { key: "hold", value: data.risk.hold },
    { key: "block", value: data.risk.block },
  ] as const;
  const total = data.risk.allow + data.risk.challenge + data.risk.hold + data.risk.block;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.riskMix.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {total === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("metrics.riskMix.empty")}</Text>
        ) : (
          rows.map((row) => (
            <View key={row.key} className="flex-row items-center justify-between gap-2">
              <Badge variant={decisionVariant(row.key)}>{t(riskDecisionLabelKey(row.key))}</Badge>
              <Text className="font-semibold">
                {row.value}
                <Text className="text-xs font-normal text-muted-foreground">
                  {" "}
                  {percentOf(row.value, total)}
                </Text>
              </Text>
            </View>
          ))
        )}
        <Text className="text-xs text-muted-foreground">
          {t("metrics.riskMix.pending", { count: data.risk.pendingReview })}
        </Text>
      </CardContent>
    </Card>
  );
}

export function DisputePipelinePanel({
  data,
  t,
  onOpenDisputes,
}: {
  data: AdminOverview;
  t: Translate;
  onOpenDisputes?: () => void;
}): React.JSX.Element {
  const rows = [
    { key: "open", value: data.disputes.open },
    { key: "under_review", value: data.disputes.underReview },
    { key: "resolved", value: data.disputes.resolved },
    { key: "withdrawn", value: data.disputes.withdrawn },
    { key: "total", value: data.disputes.total },
  ] as const;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.disputes.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {rows.map((row) => (
          <View key={row.key} className="flex-row items-center justify-between gap-2">
            <Text className="text-sm text-muted-foreground">
              {t(`metrics.disputes.${row.key}`)}
            </Text>
            <Text className="font-semibold">
              {row.value}
              {row.key === "total" ? null : (
                <Text className="text-xs font-normal text-muted-foreground">
                  {" "}
                  {percentOf(row.value, data.disputes.total)}
                </Text>
              )}
            </Text>
          </View>
        ))}
        {onOpenDisputes ? (
          <Button size="sm" variant="outline" className="self-start" onPress={onOpenDisputes}>
            {t("metrics.disputes.openAction")}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function TopRulesPanel({
  data,
  t,
  onManageRules,
}: {
  data: AdminOverview;
  t: Translate;
  onManageRules?: () => void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.rules.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        {data.topRules.length === 0 ? (
          <EmptyState title={t("metrics.rules.empty")} />
        ) : (
          data.topRules.map((rule) => (
            <View key={rule.ruleCode} className="gap-1 rounded-md border border-border p-3">
              <Text className="font-mono text-xs">{rule.ruleCode}</Text>
              <Text className="text-sm font-semibold">
                {t("metrics.rules.hits", { count: rule.count })}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {t("metrics.rules.hold", { count: rule.hold })} ·{" "}
                {t("metrics.rules.block", { count: rule.block })}
              </Text>
            </View>
          ))
        )}
        {onManageRules ? (
          <Button size="sm" variant="outline" className="self-start" onPress={onManageRules}>
            {t("metrics.rules.manage")}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
