"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import {
  resetLabSandbox,
  runLabScenario,
  runQrAdversarialLibrary,
  updateLabDefense,
} from "./mutations";
import { LAB_SCENARIO_CODES, layerCoverage, type LabRun, type LabScenarioCode } from "./model";
import {
  labErrorCode,
  useInvalidateLabQueries,
  useLabDefenses,
  useLabRunEvents,
  useLabRuns,
  useLabScenarios,
} from "./queries";

type LabAction =
  | { kind: "reset" }
  | { kind: "run"; scenario: LabScenarioCode; defenseEnabled?: boolean }
  | { kind: "qr"; defenseEnabled?: boolean }
  | { kind: "defense"; scenario: LabScenarioCode; defenseEnabled: boolean }
  | { kind: "compare"; scenario: LabScenarioCode };

const ERROR_KEYS: Record<string, string> = {
  LAB_UNAUTHENTICATED: "errors.unauthorized",
  LAB_FORBIDDEN: "errors.forbidden",
  LAB_INVALID_INPUT: "errors.invalid",
  LAB_SCENARIO_NOT_FOUND: "errors.notFound",
  LAB_RUN_NOT_FOUND: "errors.notFound",
  LAB_NOT_LAB_USER: "errors.labUser",
  LAB_WALLET_NOT_FOUND: "errors.notFound",
};

export interface LabComparison {
  scenario: LabScenarioCode;
  offRunId: string;
  onRunId: string;
}

export function useAttackLab() {
  const t = useTranslations("lab");
  const invalidate = useInvalidateLabQueries();
  const scenariosQuery = useLabScenarios();
  const defensesQuery = useLabDefenses();
  const runsQuery = useLabRuns();

  const [selectedScenario, setSelectedScenario] = React.useState<LabScenarioCode>("structuring");
  const [activeRunId, setActiveRunId] = React.useState<string | null>(null);
  const [comparison, setComparison] = React.useState<LabComparison | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);

  const eventsQuery = useLabRunEvents(activeRunId);

  const defenseEnabledByScenario = React.useMemo(() => {
    const map = new Map<string, boolean>();
    for (const item of defensesQuery.data?.items ?? []) {
      map.set(item.scenario, item.defenseEnabled);
    }
    return map;
  }, [defensesQuery.data]);

  const mutation = useAuthOwnedMutation(
    async (action: LabAction) => {
      switch (action.kind) {
        case "reset":
          return await resetLabSandbox();
        case "run":
          return await runLabScenario(action);
        case "qr":
          return await runQrAdversarialLibrary(
            action.defenseEnabled !== undefined ? { defenseEnabled: action.defenseEnabled } : {},
          );
        case "defense":
          return await updateLabDefense(action);
        case "compare": {
          const off = await runLabScenario({ scenario: action.scenario, defenseEnabled: false });
          const on = await runLabScenario({ scenario: action.scenario, defenseEnabled: true });
          return { off, on };
        }
      }
    },
    {
      onSuccess: async (result, action, isCurrent) => {
        await invalidate();
        if (!isCurrent()) return;
        setFormError(null);
        if (action.kind === "run" || action.kind === "qr") {
          setActiveRunId((result as LabRun).id);
          setComparison(null);
        } else if (action.kind === "compare") {
          const { off, on } = result as { off: LabRun; on: LabRun };
          setComparison({ scenario: action.scenario, offRunId: off.id, onRunId: on.id });
          setActiveRunId(on.id);
        }
      },
      onError: (error) => {
        const key = ERROR_KEYS[labErrorCode(error)];
        setFormError(key ? t(key as never) : t("errors.generic"));
      },
    },
  );

  const runs = runsQuery.data?.items ?? [];
  const activeRun = React.useMemo(
    () => runs.find((run) => run.id === activeRunId) ?? null,
    [runs, activeRunId],
  );
  // After a mutation the runs query may lag one tick; fall back to the
  // mutation payload id so the timeline can load immediately.
  const effectiveRunId = activeRunId;
  const comparisonRuns = React.useMemo(() => {
    if (!comparison) return null;
    return {
      off: runs.find((run) => run.id === comparison.offRunId) ?? null,
      on: runs.find((run) => run.id === comparison.onRunId) ?? null,
    };
  }, [comparison, runs]);

  function selectScenario(code: LabScenarioCode) {
    setSelectedScenario(code);
    setFormError(null);
  }

  function runSelected(defenseEnabled?: boolean) {
    setFormError(null);
    void mutation.run({
      kind: "run",
      scenario: selectedScenario,
      ...(defenseEnabled !== undefined ? { defenseEnabled } : {}),
    });
  }

  function runForScenario(code: LabScenarioCode, defenseEnabled?: boolean) {
    setSelectedScenario(code);
    setFormError(null);
    void mutation.run({
      kind: "run",
      scenario: code,
      ...(defenseEnabled !== undefined ? { defenseEnabled } : {}),
    });
  }

  function toggleDefense(code: LabScenarioCode, next: boolean) {
    setFormError(null);
    void mutation.run({ kind: "defense", scenario: code, defenseEnabled: next });
  }

  function runComparison() {
    setFormError(null);
    void mutation.run({ kind: "compare", scenario: selectedScenario });
  }

  function runQrLibrary(defenseEnabled?: boolean) {
    setFormError(null);
    void mutation.run({
      kind: "qr",
      ...(defenseEnabled !== undefined ? { defenseEnabled } : {}),
    });
  }

  function resetSandbox() {
    setFormError(null);
    void mutation.run({ kind: "reset" });
  }

  function openRun(runId: string) {
    setActiveRunId(runId);
    const run = runs.find((item) => item.id === runId);
    if (run && (LAB_SCENARIO_CODES as readonly string[]).includes(run.scenario)) {
      setSelectedScenario(run.scenario as LabScenarioCode);
    }
  }

  function refresh() {
    mutation.reset();
    setFormError(null);
    void invalidate();
  }

  const events = React.useMemo(() => eventsQuery.data ?? [], [eventsQuery.data]);
  const layerCoverageForRun = React.useMemo(() => layerCoverage(events), [events]);

  return {
    data: {
      scenarios: scenariosQuery.data?.items ?? [],
      defenseEnabledByScenario,
      runs,
      activeRun,
      events,
      eventsLoading: activeRunId !== null && eventsQuery.isPending,
      layerCoverage: layerCoverageForRun,
      comparisonRuns,
      loading: scenariosQuery.isPending || defensesQuery.isPending || runsQuery.isPending,
      loadError: Boolean(scenariosQuery.error || defensesQuery.error || runsQuery.error),
    },
    state: {
      selectedScenario,
      activeRunId: effectiveRunId,
      comparison,
      formError,
      pending: mutation.isPending,
      refreshing: scenariosQuery.isFetching || defensesQuery.isFetching || runsQuery.isFetching,
    },
    actions: {
      selectScenario,
      runSelected,
      runForScenario,
      toggleDefense,
      runComparison,
      runQrLibrary,
      resetSandbox,
      openRun,
      refresh,
    },
  };
}

export type AttackLabModel = ReturnType<typeof useAttackLab>;
