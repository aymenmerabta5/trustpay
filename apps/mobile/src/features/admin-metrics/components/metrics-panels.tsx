import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import type { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import {
  decisionVariant,
  formatOverviewAmount,
  formatOverviewDay,
  formatOverviewTime,
  prettyAction,
  riskDecisionLabelKey,
  shortId,
} from "../model";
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
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.riskMix.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {rows.map((row) => (
          <View key={row.key} className="flex-row items-center justify-between gap-2">
            <Badge variant={decisionVariant(row.key)}>{t(riskDecisionLabelKey(row.key))}</Badge>
            <Text className="font-semibold">{row.value}</Text>
          </View>
        ))}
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
}: {
  data: AdminOverview;
  t: Translate;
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
            <Text className="font-semibold">{row.value}</Text>
          </View>
        ))}
      </CardContent>
    </Card>
  );
}

export function TopRulesPanel({
  data,
  t,
}: {
  data: AdminOverview;
  t: Translate;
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
      </CardContent>
    </Card>
  );
}

export function CurrencyBookPanel({
  data,
  locale,
  t,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.currencyBook.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {data.currencies.length === 0 ? (
          <EmptyState title={t("metrics.currencyBook.empty")} />
        ) : (
          data.currencies.map((row) => (
            <View key={row.currency} className="gap-1 rounded-md border border-border p-3">
              <View className="flex-row items-center justify-between gap-2">
                <Badge variant="outline">{row.currency}</Badge>
                <Text className="font-semibold">
                  {formatOverviewAmount(row.walletBalanceMinor, row.currency, locale)}
                </Text>
              </View>
              <Text className="text-xs text-muted-foreground">
                {t("metrics.currencyBook.balance")} · {t("metrics.currencyBook.held")}:{" "}
                {formatOverviewAmount(row.heldMinor, row.currency, locale)}
              </Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function SystemWalletsPanel({
  data,
  locale,
  t,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.systemWallets.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {data.systemWallets.length === 0 ? (
          <EmptyState title={t("metrics.systemWallets.empty")} />
        ) : (
          data.systemWallets.map((row) => (
            <View
              key={`${row.currency}:${row.systemKind}`}
              className="flex-row items-center justify-between gap-2 rounded-md border border-border p-3"
            >
              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-medium">{row.systemKind}</Text>
                <Text className="text-xs text-muted-foreground">{row.currency}</Text>
              </View>
              <View className="items-end">
                <Text className="font-semibold">
                  {formatOverviewAmount(row.balanceMinor, row.currency, locale)}
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {t("metrics.currencyBook.held")}:{" "}
                  {formatOverviewAmount(row.heldMinor, row.currency, locale)}
                </Text>
              </View>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function TrendPanel({
  data,
  locale,
  t,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  const recent = data.series.slice(-7).reverse();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("metrics.trend.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {recent.length === 0 ? (
          <EmptyState title={t("metrics.trend.empty")} />
        ) : (
          recent.map((point) => (
            <View key={point.date} className="flex-row flex-wrap items-center gap-2">
              <Text className="w-16 text-xs text-muted-foreground">
                {formatOverviewDay(point.date, locale)}
              </Text>
              <Text className="text-sm font-medium">
                {formatOverviewAmount(point.volumeMinor, data.currency, locale)}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {point.payments} · {point.fraud}
              </Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function OperationsFeed({
  data,
  locale,
  t,
}: {
  data: AdminOverview;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  return (
    <View className="gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("metrics.feed.riskTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-2">
          {data.recentRiskEvents.length === 0 ? (
            <EmptyState title={t("metrics.feed.empty")} />
          ) : (
            data.recentRiskEvents.map((event) => (
              <View key={event.id} className="gap-1 rounded-md border border-border p-3">
                <View className="flex-row flex-wrap items-center gap-2">
                  <Badge variant={decisionVariant(event.decision)}>
                    {t(riskDecisionLabelKey(event.decision))}
                  </Badge>
                  <Text className="text-xs text-muted-foreground">
                    {t("metrics.feed.score", { score: event.score })}
                  </Text>
                  <Text className="ms-auto text-xs text-muted-foreground">
                    {formatOverviewTime(event.createdAt, locale)}
                  </Text>
                </View>
                <Text className="text-sm font-medium">
                  {event.userLabel ?? t("metrics.feed.guest")}
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {event.reason ?? `${event.subjectType} · ${shortId(event.subjectId ?? event.id)}`}
                </Text>
              </View>
            ))
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("metrics.feed.auditTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-2">
          {data.recentAudit.length === 0 ? (
            <EmptyState title={t("metrics.feed.empty")} />
          ) : (
            data.recentAudit.map((entry) => (
              <View key={entry.id} className="gap-1 rounded-md border border-border p-3">
                <Text className="text-sm font-medium">{prettyAction(entry.action)}</Text>
                <Text className="text-xs text-muted-foreground">
                  {entry.entityType} · {shortId(entry.entityId ?? entry.id)}
                </Text>
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text className="text-xs text-muted-foreground">
                    {formatOverviewTime(entry.createdAt, locale)}
                  </Text>
                  {entry.currency && entry.amountMinor !== null ? (
                    <Text className="text-xs font-medium">
                      {formatOverviewAmount(entry.amountMinor, entry.currency, locale)}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </CardContent>
      </Card>
    </View>
  );
}
