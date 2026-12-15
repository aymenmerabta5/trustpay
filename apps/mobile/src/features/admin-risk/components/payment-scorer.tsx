import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { FraudScorerModel, ScorerPreset } from "../use-fraud-scorer";
import { FraudDecisionCard } from "./fraud-decision-card";
import { ScorerForm } from "./scorer-form";

const PRESETS: readonly ScorerPreset[] = ["ordinary", "hardCase", "simSwap", "newMerchantBurst"];

/** QR payment scoring workspace: presets, payment fields and explained decision. */
export function PaymentScorer({ model }: { model: FraudScorerModel }): React.JSX.Element {
  return (
    <View className="gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{model.t("scorer.title")}</CardTitle>
          <CardDescription>{model.t("scorer.description")}</CardDescription>
        </CardHeader>
        <CardContent className="gap-4">
          <View className="gap-2">
            <Text className="text-xs font-medium text-muted-foreground">
              {model.t("scorer.presetTitle")}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <Button
                  key={preset}
                  size="sm"
                  variant="outline"
                  disabled={model.pending}
                  onPress={() => model.applyPreset(preset)}
                >
                  {model.t(`scorer.preset.${preset}`)}
                </Button>
              ))}
            </View>
          </View>
          <ScorerForm t={model.t} form={model.form} />
        </CardContent>
      </Card>
      <FraudDecisionCard
        t={model.t}
        locale={model.locale}
        result={model.result}
        pending={model.pending}
        errorText={model.errorText}
      />
    </View>
  );
}
