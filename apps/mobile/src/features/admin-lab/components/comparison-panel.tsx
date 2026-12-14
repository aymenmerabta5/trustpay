import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { verdictKey, verdictOf } from "../model";
import type { LabRun } from "../types";
import type { AttackLabModel } from "../use-attack-lab";

type T = AttackLabModel["t"];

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
