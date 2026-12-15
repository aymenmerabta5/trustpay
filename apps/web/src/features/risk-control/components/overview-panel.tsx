"use client";

import type * as React from "react";
import type { RiskControlTab, RiskNextAction } from "../types";
import type { LiveFeedViewProps } from "../use-live-feed";
import type { MissionControlViewProps } from "../use-mission-control";
import type { NextActionsViewProps } from "../use-next-actions";
import { NextActionsPanel } from "./next-actions-panel";
import { OverviewHealth } from "./overview-health";
import { OverviewMetrics } from "./overview-metrics";
import { ErrorPanel, LoadingPanel } from "./shared";

/**
 * Overview tab (plan §4.4): health, counts, budget and a live preview, with
 * the deterministic next actions on top. Missing state is shown as loading or
 * an error, never as a fabricated zero.
 */
export interface OverviewPanelProps {
  mission: MissionControlViewProps;
  feed: LiveFeedViewProps;
  nextActions: NextActionsViewProps;
  onOpenTab: (tab: RiskControlTab) => void;
  onOpenRun: (runId: string) => void;
  onOpenNextAction: (item: RiskNextAction) => void;
}

export function OverviewPanel({
  mission,
  feed,
  nextActions,
  onOpenTab,
  onOpenRun,
  onOpenNextAction,
}: OverviewPanelProps): React.JSX.Element {
  const t = mission.translate;
  return (
    <div className="flex flex-col gap-6">
      {mission.loadErrorText ? (
        <ErrorPanel
          title={t("overview.errorTitle")}
          message={mission.loadErrorText}
          retryLabel={t("common.retry")}
          onRetry={mission.retry}
        />
      ) : mission.isLoading ? (
        <LoadingPanel label={t("common.loading")} />
      ) : null}

      <OverviewMetrics mission={mission} />
      <OverviewHealth mission={mission} feed={feed} onOpenTab={onOpenTab} onOpenRun={onOpenRun} />

      <NextActionsPanel
        actions={nextActions}
        locale={mission.locale}
        onOpen={onOpenNextAction}
        limit={5}
        compact
      />
    </div>
  );
}
