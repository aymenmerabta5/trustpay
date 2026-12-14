import type * as React from "react";
import { Pressable, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import {
  decisionKey,
  decisionOf,
  formatLabDate,
  formatLabMoney,
  outcomeNumber,
  outcomeString,
  scenarioTitleKey,
  verdictKey,
  verdictOf,
} from "../model";
import type { LabRun, LabRunEvent } from "../types";
import type { AttackLabModel } from "../use-attack-lab";

type T = AttackLabModel["t"];

function VerdictBadge({ run, t }: { run: LabRun | null; t: T }): React.JSX.Element | null {
  const verdict = verdictOf(run);
  const key = verdictKey(verdict);
  if (!key) return null;
  return (
    <Badge
      variant={
        verdict === "stopped" ? "default" : verdict === "succeeded" ? "destructive" : "secondary"
      }
    >
      {t(key)}
    </Badge>
  );
}

export function VerdictPanel({
  run,
  locale,
  t,
}: {
  run: LabRun | null;
  locale: string;
  t: T;
}): React.JSX.Element {
  const drained = outcomeNumber(run, "drainedMinor");
  const funding = outcomeNumber(run, "fundingSpentMinor");
  const stoppedBy = outcomeString(run, "stoppedBy");
  return (
    <Card>
      <CardHeader>
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>{t("lab.verdictTitle")}</CardTitle>
          <VerdictBadge run={run} t={t} />
        </View>
        <CardDescription>{t("lab.verdictDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        {!run ? (
          <EmptyState title={t("lab.noRunTitle")} description={t("lab.noRunDescription")} />
        ) : (
          <View className="flex-row flex-wrap gap-3">
            <Stat label={t("lab.drained")} value={formatLabMoney(drained, "USD", locale)} />
            <Stat label={t("lab.fundingSpent")} value={formatLabMoney(funding, "USD", locale)} />
            <Stat label={t("lab.stoppedBy")} value={stoppedBy ?? "—"} />
            <Stat
              label={t("lab.stepsSummary")}
              value={t("lab.stepsCounts", {
                allowed: outcomeNumber(run, "allowedCount"),
                challenged: outcomeNumber(run, "challengedCount"),
                held: outcomeNumber(run, "heldCount"),
                blocked: outcomeNumber(run, "blockedCount"),
              })}
            />
          </View>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View className="min-w-[45%] flex-1 gap-1">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text className="font-semibold">{value}</Text>
    </View>
  );
}

export function ComparisonPanel({
  offRun,
  onRun,
  t,
}: {
  offRun: LabRun | null;
  onRun: LabRun | null;
  t: T;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("lab.comparisonTitle")}</CardTitle>
        <CardDescription>{t("lab.comparisonDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        <ComparisonRow label={t("lab.compareOff")} run={offRun} t={t} />
        <ComparisonRow label={t("lab.compareOn")} run={onRun} t={t} />
      </CardContent>
    </Card>
  );
}

function ComparisonRow({
  label,
  run,
  t,
}: {
  label: string;
  run: LabRun | null;
  t: T;
}): React.JSX.Element {
  const key = verdictKey(verdictOf(run));
  return (
    <View className="flex-row items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
      <Text className="text-sm font-medium">{label}</Text>
      <Text className="text-sm text-muted-foreground">{key ? t(key) : "—"}</Text>
    </View>
  );
}

export function StepTimeline({
  events,
  pending,
  locale,
  t,
}: {
  events: readonly LabRunEvent[];
  pending: boolean;
  locale: string;
  t: T;
}): React.JSX.Element {
  const steps = events.filter((event) => event.kind === "step");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("lab.timelineTitle")}</CardTitle>
        <CardDescription>{t("lab.timelineDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {steps.length === 0 ? (
          <EmptyState title={t("lab.noStepsTitle")} description={t("lab.noStepsDescription")} />
        ) : (
          steps.map((event, index) => {
            const decision = decisionOf(event);
            const isLatest = pending && index === steps.length - 1;
            return (
              <View
                key={event.id}
                className={
                  isLatest
                    ? "gap-1 rounded-md border border-border bg-muted px-3 py-2"
                    : "gap-1 rounded-md border border-border px-3 py-2"
                }
              >
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text className="text-xs text-muted-foreground">
                    #
                    {typeof event.meta["stepIndex"] === "number"
                      ? event.meta["stepIndex"]
                      : index + 1}
                  </Text>
                  {decision ? (
                    <Badge
                      variant={
                        decision === "blocked"
                          ? "destructive"
                          : decision === "held"
                            ? "outline"
                            : decision === "challenged"
                              ? "secondary"
                              : "default"
                      }
                    >
                      {t(decisionKey(decision))}
                    </Badge>
                  ) : null}
                  <Text className="text-xs text-muted-foreground">
                    {formatLabDate(event.createdAt, locale)}
                  </Text>
                </View>
                <Text className="text-sm">{event.message}</Text>
              </View>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

export function RiskFeed({
  events,
  locale,
  t,
}: {
  events: readonly LabRunEvent[];
  locale: string;
  t: T;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("lab.riskFeedTitle")}</CardTitle>
        <CardDescription>{t("lab.riskFeedDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {events.length === 0 ? (
          <EmptyState
            title={t("lab.noRiskEventsTitle")}
            description={t("lab.noRiskEventsDescription")}
          />
        ) : (
          events.map((event) => (
            <View key={event.id} className="gap-1 rounded-md border border-border px-3 py-2">
              <View className="flex-row flex-wrap items-center gap-2">
                <Badge variant="outline">{String(event.meta["ruleCode"] ?? "")}</Badge>
                <Text className="text-xs text-muted-foreground">
                  {formatLabDate(event.createdAt, locale)}
                </Text>
              </View>
              <Text className="text-sm">{event.message}</Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function RecentRuns({
  runs,
  activeRunId,
  onOpenRun,
  locale,
  t,
}: {
  runs: readonly LabRun[];
  activeRunId: string | null;
  onOpenRun: (runId: string) => void;
  locale: string;
  t: T;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("lab.recentRunsTitle")}</CardTitle>
        <CardDescription>{t("lab.recentRunsDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {runs.length === 0 ? (
          <EmptyState title={t("lab.noRunsTitle")} description={t("lab.noRunsDescription")} />
        ) : (
          runs.map((run) => (
            <Pressable
              key={run.id}
              accessibilityRole="button"
              accessibilityState={{ selected: run.id === activeRunId }}
              onPress={() => onOpenRun(run.id)}
              className={
                run.id === activeRunId
                  ? "flex-row flex-wrap items-center gap-2 rounded-md border border-primary bg-muted px-3 py-2"
                  : "flex-row flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2"
              }
            >
              <Text className="flex-1 text-sm font-medium">
                {t(scenarioTitleKey(run.scenario))}
              </Text>
              <VerdictBadge run={run} t={t} />
              <Text className="text-xs text-muted-foreground">
                {formatLabDate(run.createdAt, locale)}
              </Text>
            </Pressable>
          ))
        )}
      </CardContent>
    </Card>
  );
}
