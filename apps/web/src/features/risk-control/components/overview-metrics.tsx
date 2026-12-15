"use client";

import type * as React from "react";
import { formatMinorAmount } from "../model";
import type { MissionControlViewProps } from "../use-mission-control";
import { MetricTile } from "./shared";

/** Top count/budget strip of the Overview tab (plan §4.4). */
export function OverviewMetrics({
  mission,
}: {
  mission: MissionControlViewProps;
}): React.JSX.Element {
  const t = mission.translate;
  const state = mission.state;
  return (
    <section aria-labelledby="overview-metrics" className="flex flex-col gap-3">
      <h2 id="overview-metrics" className="sr-only">
        {t("overview.title")}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label={t("overview.agentsTitle")}
          value={mission.runningCount}
          hint={`${t("overview.running")} · ${t("overview.waitingApproval")} ${mission.waitingApprovalCount}`}
          tone={mission.waitingApprovalCount > 0 ? "warning" : "success"}
        />
        <MetricTile
          label={t("overview.approvalsTitle")}
          value={mission.pendingApprovalCount}
          hint={`${t("overview.highRiskApprovals")}: ${mission.highRiskApprovalCount}`}
          tone={mission.highRiskApprovalCount > 0 ? "danger" : "info"}
        />
        <MetricTile
          label={t("overview.failed")}
          value={mission.failedRunCount}
          hint={t("overview.runsTitle")}
          tone={mission.failedRunCount > 0 ? "danger" : "success"}
        />
        <MetricTile
          label={t("overview.costToday")}
          value={state ? formatMinorAmount(state.spentTodayMinor, mission.locale) : "—"}
          hint={
            state
              ? `${t("control.dailyBudget")}: ${formatMinorAmount(state.dailyBudgetMinor, mission.locale)}`
              : t("common.loading")
          }
          tone={state && state.spentTodayMinor >= state.dailyBudgetMinor ? "danger" : "info"}
        />
      </div>
    </section>
  );
}
