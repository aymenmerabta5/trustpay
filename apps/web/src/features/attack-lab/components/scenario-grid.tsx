"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import type { LabScenario, LabScenarioCode } from "../model";
import { ScenarioCard } from "./scenario-card";

export interface ScenarioGridProps {
  scenarios: readonly LabScenario[];
  loading: boolean;
  selectedScenario: string;
  pending: boolean;
  defensesReady: boolean;
  defenseEnabledByScenario: ReadonlyMap<string, boolean>;
  onSelect: (code: LabScenarioCode) => void;
  onToggleDefense: (code: LabScenarioCode, next: boolean) => void;
  onRun: (code: LabScenarioCode, defenseEnabled: boolean) => void;
}

export function ScenarioGrid(props: ScenarioGridProps): React.JSX.Element {
  const t = useTranslations("lab");
  return (
    <section aria-label={t("scenariosTitle")} aria-busy={props.loading}>
      <h2 className="mb-3 text-lg font-semibold">{t("scenariosTitle")}</h2>
      {props.loading && props.scenarios.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {props.scenarios.map((scenario) => {
            const defenseEnabled = props.defenseEnabledByScenario.get(scenario.code) ?? true;
            return (
              <ScenarioCard
                key={scenario.code}
                code={scenario.code}
                expectedDefense={scenario.expectedDefense}
                defenseEnabled={defenseEnabled}
                defensesReady={props.defensesReady}
                selected={props.selectedScenario === scenario.code}
                pending={props.pending}
                onSelect={() => props.onSelect(scenario.code)}
                onToggleDefense={(next) => props.onToggleDefense(scenario.code, next)}
                onRun={() => props.onRun(scenario.code, defenseEnabled)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
