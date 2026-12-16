"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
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
  setLabDefenseCache,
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
  const queryClient = useQueryClient();
  const invalidate = useInvalidateLabQueries();
  const scenariosQuery = useLabScenarios();
  const defensesQuery = useLabDefenses();
  const runsQuery = useLabRuns();

  const [selectedScenario, setSelectedScenario] = React.useState<LabScenarioCode>("structuring");
  const [activeRunId, setActiveRunId] = React.useState<string | null>(null);
  // Last run returned by a mutation: the runs query may lag one tick (or be
  // unavailable), and the verdict/defense panels should still resolve.
  const [lastRun, setLastRun] = React.useState<LabRun | null>(null);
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
          // Defenses are toggled only for this scenario's rules: the engine's
          // fail-safe holds everything if the whole rule set is disabled, so
          // a full-stack "all off" leg cannot show an unprotected attack.
          const off = await runLabScenario({
            scenario: action.scenario,
            defenseEnabled: false,
          });
          const on = await runLabScenario({
            scenario: action.scenario,
            defenseEnabled: true,
          });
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
          const run = result as LabRun;
          setLastRun(run);
          setActiveRunId(run.id);
          setComparison(null);
        } else if (action.kind === "compare") {
          const { off, on } = result as { off: LabRun; on: LabRun };
          setLastRun(on);
          setComparison({ scenario: action.scenario, offRunId: off.id, onRunId: on.id });
          setActiveRunId(on.id);
        } else if (action.kind === "reset") {
          // The sandbox is back to its initial state: drop every stale
          // selection so the verdict/timeline/layers panels stop showing
          // the pre-reset run as if it were current.
          setLastRun(null);
          setActiveRunId(null);
          setComparison(null);
        }
      },
      onError: (error) => {
        // Reconcile an optimistic defense flip with the server state.
        void invalidate();
        const key = ERROR_KEYS[labErrorCode(error)];
        setFormError(key ? t(key as never) : t("errors.generic"));
      },
    },
  );

  const runs = runsQuery.data?.items ?? [];
  const activeRun = React.useMemo(() => {
    const fromRuns = runs.find((run) => run.id === activeRunId);
    if (fromRuns) return fromRuns;
    return lastRun !== null && lastRun.id === activeRunId ? lastRun : null;
  }, [runs, activeRunId, lastRun]);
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
    // Flip the cached flag immediately; the mutation invalidation reconciles
    // with the server. Ignored (superseded) calls never reach onError, so
    // they reconcile explicitly here.
    setLabDefenseCache(queryClient, code, next);
    void mutation.run({ kind: "defense", scenario: code, defenseEnabled: next }).then((outcome) => {
      if (outcome.status !== "success") void invalidate();
    });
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

  function retryEvents() {
    void eventsQuery.refetch();
  }

  return {
    data: {
      scenarios: scenariosQuery.data?.items ?? [],
      defenseEnabledByScenario,
      defensesReady: defensesQuery.isSuccess,
      runs,
      activeRun,
      events,
      eventsLoading: activeRunId !== null && eventsQuery.isPending,
      eventsError: Boolean(eventsQuery.error),
      layerCoverage: layerCoverageForRun,
      comparisonRuns,
      loading: scenariosQuery.isPending || defensesQuery.isPending || runsQuery.isPending,
      loadError: Boolean(scenariosQuery.error || defensesQuery.error || runsQuery.error),
    },
    state: {
      selectedScenario,
      activeRunId,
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
      retryEvents,
    },
  };
}

export type AttackLabModel = ReturnType<typeof useAttackLab>;
