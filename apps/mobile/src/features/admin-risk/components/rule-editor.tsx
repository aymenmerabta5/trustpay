import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { FormField } from "@/features/admin-users/components/admin-ui";
import { OptionChips } from "@/features/admin-users/components/option-chips";
import { conditionFieldKey, decisionKey, RISK_DECISIONS, ruleTypeOf } from "../model";
import type { RiskRulesModel } from "../use-risk-rules";

export function RuleEditor({ model }: { model: RiskRulesModel }): React.JSX.Element | null {
  const { t, selected, values } = model;
  if (!selected) return null;
  const actionOptions = RISK_DECISIONS.map((decision) => ({
    value: decision,
    label: t(decisionKey(decision)),
  }));
  const enabledOptions = [
    { value: "on", label: t("rules.enabled") },
    { value: "off", label: t("rules.disabled") },
  ] as const;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {t("rules.editing")}: {selected.name}
        </CardTitle>
        <CardDescription>
          {selected.code} · {t("rules.typeLabel")}: {ruleTypeOf(selected)} · {t("rules.scopeLabel")}
          : {selected.scope}
        </CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        {model.error.save ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("rules.saveErrorTitle")}</AlertTitle>
            <AlertDescription>{model.error.save}</AlertDescription>
          </Alert>
        ) : null}
        <OptionChips
          label={t("rules.action")}
          options={actionOptions}
          value={values.action}
          disabled={model.pending.saving}
          onChange={model.setAction}
        />
        <FormField label={t("rules.score")}>
          <Input
            value={values.scoreContribution}
            onChangeText={model.setScore}
            keyboardType="number-pad"
            editable={!model.pending.saving}
          />
        </FormField>
        <FormField label={t("rules.priority")}>
          <Input
            value={values.priority}
            onChangeText={model.setPriority}
            keyboardType="number-pad"
            editable={!model.pending.saving}
          />
        </FormField>
        <OptionChips
          label={t("rules.enabled")}
          options={enabledOptions}
          value={values.enabled ? "on" : "off"}
          disabled={model.pending.saving}
          onChange={(next) => model.setEnabled(next === "on")}
        />
        {model.fieldKeys.length > 0 ? (
          model.fieldKeys.map((fieldKey) => (
            <FormField key={fieldKey} label={t(conditionFieldKey(fieldKey))}>
              <Input
                value={values.fields[fieldKey] ?? ""}
                onChangeText={(value) => model.setConditionField(fieldKey, value)}
                keyboardType="number-pad"
                editable={!model.pending.saving}
              />
            </FormField>
          ))
        ) : (
          <Text className="text-sm text-muted-foreground">{t("rules.noNumericFields")}</Text>
        )}
        {model.numberError ? (
          <Text accessibilityRole="alert" className="text-sm text-destructive">
            {model.numberError}
          </Text>
        ) : null}
        <View className="flex-row flex-wrap gap-2">
          <Button
            disabled={model.pending.saving}
            isLoading={model.pending.saving}
            onPress={() => void model.save()}
          >
            {t("rules.save")}
          </Button>
          <Button variant="outline" disabled={model.pending.saving} onPress={model.close}>
            {t("rules.close")}
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}
