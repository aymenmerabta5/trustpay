import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { decisionKey, ruleTypeOf } from "../model";
import type { RiskRulesModel } from "../use-risk-rules";
import { EmptyState, LoadError, LoadingBlock } from "@/features/admin-users/components/admin-ui";

export function RuleList({
  model,
}: {
  model: Pick<
    RiskRulesModel,
    | "t"
    | "items"
    | "selected"
    | "isLoading"
    | "loadErrorText"
    | "retry"
    | "selectRule"
    | "toggleRule"
    | "pendingRuleId"
    | "toggleErrorText"
  >;
}): React.JSX.Element {
  const { t } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("rules.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        {model.loadErrorText ? (
          <LoadError
            title={t("rules.errorTitle")}
            message={model.loadErrorText}
            retryLabel={t("common.retry")}
            onRetry={model.retry}
          />
        ) : null}
        {model.toggleErrorText ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("rules.toggleErrorTitle")}</AlertTitle>
            <AlertDescription>{model.toggleErrorText}</AlertDescription>
          </Alert>
        ) : null}
        {model.isLoading ? <LoadingBlock label={t("common.loading")} /> : null}
        {!model.isLoading && !model.loadErrorText && model.items.length === 0 ? (
          <EmptyState title={t("rules.empty")} />
        ) : null}
        {model.items.map((rule) => {
          const busy = model.pendingRuleId === rule.id;
          const selected = rule.id === model.selected?.id;
          return (
            <View key={rule.id} className="gap-2 rounded-lg border border-border p-3">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="font-medium">{rule.name}</Text>
                <Badge variant={rule.enabled ? "default" : "outline"}>
                  {t(rule.enabled ? "rules.enabled" : "rules.disabled")}
                </Badge>
              </View>
              <Text className="text-xs text-muted-foreground">{rule.code}</Text>
              <View className="flex-row flex-wrap items-center gap-2">
                <Badge variant="outline">{ruleTypeOf(rule)}</Badge>
                <Badge variant="secondary">{t(decisionKey(rule.action))}</Badge>
                <Text className="text-xs text-muted-foreground">
                  {t("rules.scopeLabel")}: {rule.scope} · {t("rules.priority")} {rule.priority} ·{" "}
                  {t("rules.score")} {rule.scoreContribution}
                </Text>
              </View>
              <View className="flex-row flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  isLoading={busy}
                  onPress={() => void model.toggleRule(rule)}
                >
                  {t(rule.enabled ? "rules.disable" : "rules.enable")}
                </Button>
                <Button
                  size="sm"
                  variant={selected ? "secondary" : "outline"}
                  disabled={busy}
                  accessibilityState={{ selected }}
                  onPress={() => model.selectRule(rule)}
                >
                  {t("rules.edit")}
                </Button>
              </View>
            </View>
          );
        })}
      </CardContent>
    </Card>
  );
}
