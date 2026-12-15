"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { sortNextActions } from "./model";
import {
  approvalsQueryOptions,
  controlStateQueryOptions,
  eventsQueryOptions,
  nextActionsQueryOptions,
  resolveRiskControlError,
  runsQueryOptions,
} from "./queries";
import { useRiskControlTranslations } from "./translations";
import type { RiskControlTab } from "./types";

/**
 * Mission Control shell: active tab plus the overview snapshot (control state,
 * pending approvals, runs and the deterministic next-action list). Renders
 * nothing; the screen binds tabs and cards to this model.
 */
export function useMissionControl() {
  const translate = useRiskControlTranslations();
  const locale = useLocale();
  const [activeTab, setActiveTab] = React.useState<RiskControlTab>("overview");

  const stateQuery = useQuery(controlStateQueryOptions());
  const approvalsQuery = useQuery(approvalsQueryOptions({ status: "proposed" }));
  const runsQuery = useQuery(runsQueryOptions());
  const nextActionsQuery = useQuery(nextActionsQueryOptions());
  const eventsQuery = useQuery(eventsQueryOptions());

  const runs = runsQuery.data?.items ?? [];
  const approvals = approvalsQuery.data?.items ?? [];
  const nextActions = sortNextActions(nextActionsQuery.data ?? []);
  const events = eventsQuery.data?.items ?? [];

  const queries = [stateQuery, approvalsQuery, runsQuery, nextActionsQuery, eventsQuery];
  const failed = queries.find((query) => query.error);

  return {
    translate,
    locale,
    activeTab,
    setActiveTab,
    state: stateQuery.data ?? null,
    runs,
    approvals,
    nextActions,
    events,
    runningCount: runs.filter((run) => run.status === "running").length,
    waitingApprovalCount: runs.filter((run) => run.status === "waiting_approval").length,
    failedRunCount: runs.filter((run) => run.status === "failed").length,
    pendingApprovalCount: approvals.length,
    highRiskApprovalCount: approvals.filter(
      (action) => action.riskLevel === "high" || action.riskLevel === "critical",
    ).length,
    isLoading: queries.some((query) => query.isPending),
    loadErrorText: failed
      ? (resolveRiskControlError(failed.error) ?? translate("overview.errorTitle"))
      : null,
    retry: () => {
      for (const query of queries) void query.refetch();
    },
  };
}

export type MissionControlViewProps = ReturnType<typeof useMissionControl>;
