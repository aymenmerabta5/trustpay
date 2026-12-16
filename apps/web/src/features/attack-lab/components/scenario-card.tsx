"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LabScenarioCode } from "../model";
import { scenarioI18nKey } from "../model";

export interface ScenarioCardProps {
  code: LabScenarioCode;
  expectedDefense: string;
  defenseEnabled: boolean;
  defensesReady: boolean;
  selected: boolean;
  pending: boolean;
  onSelect: () => void;
  onToggleDefense: (next: boolean) => void;
  onRun: () => void;
}

export function ScenarioCard(props: ScenarioCardProps): React.JSX.Element {
  const t = useTranslations("lab");
  const key = scenarioI18nKey(props.code);
  return (
    <Card
      data-selected={props.selected || undefined}
      className={cn(props.selected && "border-primary/60 ring-2 ring-primary/20")}
    >
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle>{t(`scenarios.${key}.title` as never)}</CardTitle>
          <Badge variant={props.defenseEnabled ? "default" : "destructive"}>
            {props.defenseEnabled ? t("defenseOn") : t("defenseOff")}
          </Badge>
        </div>
        <CardDescription>{t(`scenarios.${key}.description` as never)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-xs leading-5 text-muted-foreground">
          <span className="font-medium text-foreground">{t("expectedDefense")}: </span>
          <code dir="ltr">{props.expectedDefense}</code>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={props.selected}
            onClick={props.onSelect}
          >
            {t("inspect")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-pressed={props.defenseEnabled}
            disabled={props.pending || !props.defensesReady}
            onClick={() => props.onToggleDefense(!props.defenseEnabled)}
          >
            {props.defenseEnabled ? t("turnDefenseOff") : t("turnDefenseOn")}
          </Button>
          <Button type="button" size="sm" disabled={props.pending} onClick={props.onRun}>
            {props.code === "baseline" ? t("runControl") : t("runAttack")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
