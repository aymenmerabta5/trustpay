import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { LoadingBlock } from "@/features/admin-users/components/admin-ui";
import { LAB_SCENARIO_CODES, scenarioDescriptionKey, scenarioTitleKey } from "../model";
import type { LabScenario } from "../types";
import type { AttackLabModel } from "../use-attack-lab";

export function ScenarioList({ model }: { model: AttackLabModel }): React.JSX.Element {
  const { t } = model;
  const scenarios: LabScenario[] =
    model.data.scenarios.length > 0
      ? model.data.scenarios
      : LAB_SCENARIO_CODES.map((code) => ({
          code,
          label: code,
          description: "",
          expectedDefense: "",
        }));
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="text-lg font-semibold">
        {t("lab.scenariosTitle")}
      </Text>
      {model.data.loading && scenarios.length === 0 ? (
        <LoadingBlock label={t("common.loading")} />
      ) : (
        scenarios.map((scenario) => {
          const defenseEnabled = model.data.defenseEnabledByScenario.get(scenario.code) ?? true;
          const selected = model.state.selectedScenario === scenario.code;
          return (
            <Card key={scenario.code} className={selected ? "border-primary" : undefined}>
              <CardHeader>
                <View className="flex-row items-start justify-between gap-2">
                  <CardTitle className="flex-1">{t(scenarioTitleKey(scenario.code))}</CardTitle>
                  <Badge variant={defenseEnabled ? "default" : "destructive"}>
                    {defenseEnabled ? t("lab.defenseOn") : t("lab.defenseOff")}
                  </Badge>
                </View>
                <CardDescription>{t(scenarioDescriptionKey(scenario.code))}</CardDescription>
              </CardHeader>
              <CardContent className="gap-3">
                <Text className="text-xs text-muted-foreground">
                  {t("lab.expectedDefense")}: {scenario.expectedDefense || "—"}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    accessibilityState={{ selected }}
                    onPress={() => model.actions.selectScenario(scenario.code)}
                  >
                    {t("lab.inspect")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={model.state.pending}
                    accessibilityState={{ selected: defenseEnabled }}
                    onPress={() => model.actions.toggleDefense(scenario.code, !defenseEnabled)}
                  >
                    {defenseEnabled ? t("lab.turnDefenseOff") : t("lab.turnDefenseOn")}
                  </Button>
                  <Button
                    size="sm"
                    disabled={model.state.pending}
                    onPress={() => model.actions.runForScenario(scenario.code, defenseEnabled)}
                  >
                    {t("lab.runAttack")}
                  </Button>
                </View>
              </CardContent>
            </Card>
          );
        })
      )}
    </View>
  );
}
