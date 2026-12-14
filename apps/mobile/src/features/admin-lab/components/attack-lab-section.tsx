import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/features/admin-users/components/admin-ui";
import { riskFeedEvents } from "../model";
import type { AttackLabModel } from "../use-attack-lab";
import { ScenarioList } from "./scenario-list";
import { ComparisonPanel } from "./comparison-panel";
import { RecentRuns } from "./recent-runs";
import { RiskFeed } from "./risk-feed";
import { StepTimeline } from "./step-timeline";
import { VerdictPanel } from "./verdict-panel";

export function AttackLabSection({ model }: { model: AttackLabModel }): React.JSX.Element {
  const { t, locale, data, state, actions } = model;
  return (
    <View className="gap-4">
      <SectionHeading
        badge={t("lab.badge")}
        title={t("lab.title")}
        description={t("lab.description")}
      />
      <View className="flex-row flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={state.pending} onPress={actions.resetSandbox}>
          {state.pending ? t("lab.working") : t("lab.resetSandbox")}
        </Button>
        <Button size="sm" disabled={state.pending} onPress={() => actions.runSelected()}>
          {state.pending ? t("lab.runningScenario") : t("lab.runAttack")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={state.pending}
          onPress={actions.runComparison}
        >
          {t("lab.compareButton")}
        </Button>
        <Button size="sm" variant="ghost" disabled={state.refreshing} onPress={actions.refresh}>
          {t("lab.retry")}
        </Button>
      </View>

      {data.loadError ? (
        <Alert accessibilityRole="alert" variant="destructive" className="gap-2">
          <AlertTitle>{t("lab.loadError")}</AlertTitle>
          <AlertDescription>{t("lab.loadErrorDescription")}</AlertDescription>
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={state.refreshing}
            onPress={actions.refresh}
          >
            {t("lab.retry")}
          </Button>
        </Alert>
      ) : null}

      {state.formError ? (
        <Alert accessibilityRole="alert" variant="destructive" className="gap-1">
          <AlertTitle>{t("lab.errorTitle")}</AlertTitle>
          <AlertDescription>{state.formError}</AlertDescription>
        </Alert>
      ) : null}

      <ScenarioList model={model} />
      <VerdictPanel run={data.activeRun} locale={locale} t={t} />
      {state.comparison && data.comparisonRuns ? (
        <ComparisonPanel offRun={data.comparisonRuns.off} onRun={data.comparisonRuns.on} t={t} />
      ) : null}
      <StepTimeline events={data.events} pending={state.pending} locale={locale} t={t} />
      <RiskFeed events={riskFeedEvents(data.events)} locale={locale} t={t} />
      <RecentRuns
        runs={data.runs}
        activeRunId={state.activeRunId}
        onOpenRun={actions.openRun}
        locale={locale}
        t={t}
      />
    </View>
  );
}
