import { useMemo, useState } from "react";
import { usePlatformI18n } from "@/lib/i18n";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { LAB_SCENARIO_CODES, labErrorCode, labErrorKey } from "./model";
import {
  useInvalidateLabQueries,
  useLabDefenses,
  useLabRunEvents,
  useLabRuns,
  useLabScenarios,
} from "./queries";
import {
  useResetLabMutation,
  useRunLabScenarioMutation,
  useUpdateLabDefenseMutation,
} from "./mutations";
import type { LabComparison, LabRun, LabScenarioCode } from "./types";

function isScenarioCode(code: string): code is LabScenarioCode {
  return (LAB_SCENARIO_CODES as readonly string[]).includes(code);
}

export function useAttackLab() {
  const t = useAdminNativeT();
  const { locale } = usePlatformI18n();
  const invalidate = useInvalidateLabQueries();
  const scenariosQuery = useLabScenarios();
  const defensesQuery = useLabDefenses();
  const runsQuery = useLabRuns();

  const [selectedScenario, setSelectedScenario] = useState<LabScenarioCode>("structuring");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [comparison, setComparison] = useState<LabComparison | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const eventsQuery = useLabRunEvents(activeRunId);
  const runMutation = useRunLabScenarioMutation();
  const defenseMutation = useUpdateLabDefenseMutation();
  const resetMutation = useResetLabMutation();
  const pending = runMutation.isPending || defenseMutation.isPending || resetMutation.isPending;

  const defenseEnabledByScenario = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const item of defensesQuery.data?.items ?? []) {
      map.set(item.scenario, item.defenseEnabled);
    }
    return map;
  }, [defensesQuery.data]);

  const runs = runsQuery.data?.items ?? [];
  const activeRun = runs.find((run) => run.id === activeRunId) ?? null;
  const comparisonRuns = comparison
    ? {
        off: runs.find((run) => run.id === comparison.offRunId) ?? null,
        on: runs.find((run) => run.id === comparison.onRunId) ?? null,
      }
    : null;

  async function runScenario(input: {
    scenario: LabScenarioCode;
    defenseEnabled?: boolean;
  }): Promise<LabRun | null> {
    setFormError(null);
    try {
      const run = await runMutation.mutateAsync(input);
      await invalidate();
      setActiveRunId(run.id);
      setComparison(null);
      if (isScenarioCode(run.scenario)) setSelectedScenario(run.scenario);
      return run;
    } catch (error) {
      setFormError(t(labErrorKey(labErrorCode(error))));
      return null;
    }
  }

  function runSelected(defenseEnabled?: boolean): void {
    void runScenario({
      scenario: selectedScenario,
      ...(defenseEnabled !== undefined ? { defenseEnabled } : {}),
    });
  }

  function runForScenario(code: LabScenarioCode, defenseEnabled?: boolean): void {
    setSelectedScenario(code);
    void runScenario({
      scenario: code,
      ...(defenseEnabled !== undefined ? { defenseEnabled } : {}),
    });
  }

  async function toggleDefense(code: LabScenarioCode, next: boolean): Promise<void> {
    setFormError(null);
    try {
      await defenseMutation.mutateAsync({ scenario: code, defenseEnabled: next });
      await invalidate();
    } catch (error) {
      setFormError(t(labErrorKey(labErrorCode(error))));
    }
  }

  async function runComparison(): Promise<void> {
    setFormError(null);
    setComparison(null);
    const off = await runScenario({ scenario: selectedScenario, defenseEnabled: false });
    if (!off) return;
    const on = await runScenario({ scenario: selectedScenario, defenseEnabled: true });
    if (!on) return;
    setComparison({ scenario: selectedScenario, offRunId: off.id, onRunId: on.id });
  }

  async function resetSandbox(): Promise<void> {
    setFormError(null);
    try {
      await resetMutation.mutateAsync({});
      await invalidate();
    } catch (error) {
      setFormError(t(labErrorKey(labErrorCode(error))));
    }
  }

  function openRun(runId: string): void {
    setActiveRunId(runId);
    const run = runs.find((item) => item.id === runId);
    if (run && isScenarioCode(run.scenario)) setSelectedScenario(run.scenario);
  }

  function refresh(): void {
    setFormError(null);
    void invalidate();
  }

  const loadError = Boolean(
    scenariosQuery.error || defensesQuery.error || runsQuery.error || eventsQuery.error,
  );

  return {
    t,
    locale,
    data: {
      scenarios: scenariosQuery.data?.items ?? [],
      defenseEnabledByScenario,
      runs,
      activeRun,
      events: eventsQuery.data?.items ?? [],
      comparisonRuns,
      loading: scenariosQuery.isPending || defensesQuery.isPending || runsQuery.isPending,
      loadError,
    },
    state: {
      selectedScenario,
      activeRunId,
      comparison,
      formError,
      pending,
      refreshing: scenariosQuery.isFetching || defensesQuery.isFetching || runsQuery.isFetching,
    },
    actions: {
      selectScenario: (code: LabScenarioCode) => {
        setSelectedScenario(code);
        setFormError(null);
      },
      runSelected,
      runForScenario,
      toggleDefense: (code: LabScenarioCode, next: boolean) => void toggleDefense(code, next),
      runComparison: () => void runComparison(),
      resetSandbox: () => void resetSandbox(),
      openRun,
      refresh,
    },
  };
}

export type AttackLabModel = ReturnType<typeof useAttackLab>;
