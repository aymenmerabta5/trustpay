"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AttackLabModel } from "../use-attack-lab";
import type { TierShowcaseModel } from "../use-tier-showcase";
import { LAB_SCENARIO_CODES, riskFeedEvents, type LabScenario } from "../model";
import { ComparisonPanel } from "./comparison-panel";
import { DefenseLayers } from "./defense-layers";
import { RecentRuns } from "./recent-runs";
import { RiskFeed } from "./risk-feed";
import { ScenarioGrid } from "./scenario-grid";
import { StepTimeline } from "./step-timeline";
import { TierShowcase } from "./tier-showcase";
import { VerdictPanel } from "./verdict-panel";

export function AttackLabWorkspace(
  model: AttackLabModel & { tierShowcase: TierShowcaseModel },
): React.JSX.Element {
  const t = useTranslations("lab");
  const { data, state, actions, tierShowcase } = model;
  const scenarios: LabScenario[] =
    data.scenarios.length > 0
      ? data.scenarios
      : LAB_SCENARIO_CODES.map((code) => ({
          code,
          label: code,
          description: "",
          expectedDefense: "",
        }));

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-3">
        <Badge variant="secondary" className="w-fit bg-brand-soft text-brand">
          {t("badge")}
        </Badge>
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">{t("description")}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={state.pending}
            onClick={actions.resetSandbox}
          >
            {state.pending ? t("working") : t("resetSandbox")}
          </Button>
          <Button type="button" disabled={state.pending} onClick={() => actions.runSelected()}>
            {state.pending ? t("runningScenario") : t("runAttack")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={state.pending}
            onClick={actions.runComparison}
          >
            {t("compareButton")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={state.pending}
            onClick={() => actions.runQrLibrary()}
          >
            {t("runQrLibrary")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={state.refreshing}
            onClick={actions.refresh}
          >
            {t("retry")}
          </Button>
        </div>
      </header>

      <TierShowcase
        showcase={tierShowcase.data.showcase}
        loading={tierShowcase.data.loading}
        pending={tierShowcase.state.pending}
        loadError={tierShowcase.data.loadError}
        error={tierShowcase.state.error}
        onRun={tierShowcase.actions.run}
        onRefresh={tierShowcase.actions.refresh}
        onDismissError={tierShowcase.actions.dismissError}
      />

      {data.loadError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("loadError")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{t("loadErrorDescription")}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={state.refreshing}
              onClick={actions.refresh}
            >
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {state.formError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errorTitle")}</AlertTitle>
          <AlertDescription>{state.formError}</AlertDescription>
        </Alert>
      ) : null}

      <ScenarioGrid
        scenarios={scenarios}
        loading={data.loading}
        selectedScenario={state.selectedScenario}
        pending={state.pending}
        defensesReady={data.defensesReady}
        defenseEnabledByScenario={data.defenseEnabledByScenario}
        onSelect={actions.selectScenario}
        onToggleDefense={actions.toggleDefense}
        onRun={actions.runForScenario}
      />

      <VerdictPanel run={data.activeRun} />
      {data.activeRun ? (
        <DefenseLayers report={data.layerCoverage} loading={data.eventsLoading} />
      ) : null}

      {state.comparison && data.comparisonRuns ? (
        <ComparisonPanel offRun={data.comparisonRuns.off} onRun={data.comparisonRuns.on} />
      ) : null}

      {data.eventsError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("eventsErrorTitle")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{t("eventsErrorDescription")}</span>
            <Button type="button" size="sm" variant="outline" onClick={actions.retryEvents}>
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <StepTimeline events={data.events} pending={data.eventsLoading} />
      <RiskFeed events={riskFeedEvents(data.events)} />
      <RecentRuns runs={data.runs} activeRunId={state.activeRunId} onOpenRun={actions.openRun} />
    </main>
  );
}
