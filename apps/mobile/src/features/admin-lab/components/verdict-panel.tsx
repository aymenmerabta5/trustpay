import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import { formatLabMoney, outcomeNumber, outcomeString } from "../model";
import type { LabRun } from "../types";
import type { AttackLabModel } from "../use-attack-lab";
import { VerdictBadge } from "./verdict-badge";

type T = AttackLabModel["t"];

function Stat({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View className="min-w-[45%] flex-1 gap-1">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text className="font-semibold">{value}</Text>
    </View>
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
