"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { decisionMessageKey, ruleTypeOf } from "../model";
import type { RiskTranslate } from "../translations";
import type { RiskRule } from "../types";

export interface RuleListProps {
  items: readonly RiskRule[];
  selectedId: string | null;
  isLoading: boolean;
  loadErrorText: string | null;
  pendingRuleId: string | null;
  translate: RiskTranslate;
  onSelect(rule: RiskRule): void;
  onToggle(rule: RiskRule): void;
  onRetry(): void;
}

export function RuleList({
  items,
  selectedId,
  isLoading,
  loadErrorText,
  pendingRuleId,
  translate,
  onSelect,
  onToggle,
  onRetry,
}: RuleListProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("rules.title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loadErrorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("rules.errorTitle")}</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <span>{loadErrorText}</span>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                {translate("common.retry")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {isLoading ? (
          <p role="status" className="text-sm text-muted-foreground">
            {translate("common.loading")}
          </p>
        ) : items.length === 0 && !loadErrorText ? (
          <p className="text-sm text-muted-foreground">{translate("rules.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {items.map((rule) => {
              const busy = pendingRuleId === rule.id;
              const isSelected = rule.id === selectedId;
              return (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center gap-3 px-2 py-3 aria-[current=true]:bg-muted"
                  aria-current={isSelected || undefined}
                >
                  <div className="flex min-w-52 flex-col gap-1">
                    <span className="text-sm font-medium">{rule.name}</span>
                    <code dir="ltr" className="text-start text-xs text-muted-foreground">
                      {rule.code}
                    </code>
                  </div>
                  <Badge variant="outline">{ruleTypeOf(rule)}</Badge>
                  <Badge variant="secondary">{translate(decisionMessageKey(rule.action))}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {translate("rules.scopeLabel")}: {rule.scope} · {translate("rules.priority")}{" "}
                    {rule.priority} · {translate("rules.score")} {rule.scoreContribution}
                  </span>
                  <span className="ms-auto flex items-center gap-2">
                    <Badge variant={rule.enabled ? "default" : "outline"}>
                      {translate(rule.enabled ? "rules.enabled" : "rules.disabled")}
                    </Badge>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => onToggle(rule)}
                    >
                      {translate(rule.enabled ? "rules.disable" : "rules.enable")}
                    </Button>
                    <Button
                      type="button"
                      variant={isSelected ? "secondary" : "outline"}
                      size="sm"
                      disabled={busy}
                      aria-pressed={isSelected}
                      onClick={() => onSelect(rule)}
                    >
                      {translate("rules.edit")}
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
