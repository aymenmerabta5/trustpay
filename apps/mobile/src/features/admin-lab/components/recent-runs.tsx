import type * as React from "react";
import { Pressable } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import { formatLabDate, scenarioTitleKey } from "../model";
import type { LabRun } from "../types";
import type { AttackLabModel } from "../use-attack-lab";
import { VerdictBadge } from "./verdict-badge";

type T = AttackLabModel["t"];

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
                  ? "min-h-11 flex-row flex-wrap items-center gap-2 rounded-md border border-primary bg-muted px-3 py-2"
                  : "min-h-11 flex-row flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2"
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
