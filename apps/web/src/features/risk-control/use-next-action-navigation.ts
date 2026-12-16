"use client";

import type { RiskNextAction } from "./types";
import type { ApprovalsViewProps } from "./use-approvals";
import type { MissionControlViewProps } from "./use-mission-control";

/**
 * Cross-tab navigation for the deterministic next-action panel (plan §4.9):
 * one row kind maps to one Mission Control destination. The ordering and the
 * rows themselves stay server-owned; this only routes the click.
 */
export function useNextActionNavigation({
  mission,
  approvals,
  selectRun,
}: {
  mission: MissionControlViewProps;
  approvals: ApprovalsViewProps;
  selectRun: (runId: string | null) => void;
}): (item: RiskNextAction) => void {
  const setActiveTab = mission.setActiveTab;
  return (item) => {
    switch (item.kind) {
      case "approval":
        if (item.actionId) approvals.select(item.actionId);
        setActiveTab("approvals");
        break;
      case "failed_run":
      case "high_risk_case":
        if (item.runId) selectRun(item.runId);
        setActiveTab("agents");
        break;
      case "stale_control":
        setActiveTab("controls");
        break;
      default:
        // SLA and drift rows link out through their href; without one, the
        // overview is the only honest destination in this phase.
        setActiveTab("overview");
        break;
    }
  };
}
