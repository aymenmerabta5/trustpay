"use client";

import type * as React from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { runStatusLabelKey, tierLabelKey } from "../model";
import type { RiskAgentRunStatus } from "../types";
import type { AgentRunViewProps } from "../use-agent-run";
import { RunDetailActionCard } from "./run-detail-action-card";
import { RunDetailCancel } from "./run-detail-cancel";
import { RunDetailEvidence } from "./run-detail-evidence";
import { RunDetailHeader } from "./run-detail-header";
import { RunDetailNextStep } from "./run-detail-next-step";
import { RunDetailRecommendation } from "./run-detail-recommendation";
import { RunDetailTimeline } from "./run-detail-timeline";
import { ErrorPanel, LoadingPanel } from "./shared";

/**
 * Run detail drawer (plan §4.6): header, why, evidence, timeline,
 * recommendation, proposed actions, human decision, receipt and one next step.
 * It reuses the Agents hook; nothing is fabricated when a field is absent.
 */

const ACTIVE_RUN_STATUSES: readonly RiskAgentRunStatus[] = [
  "queued",
  "dispatching",
  "running",
  "waiting_approval",
];

export interface RunDetailDrawerProps {
  agents: AgentRunViewProps;
  locale: string;
  /** Opens the approvals inbox on one action (the screen owns the selection). */
  onOpenApprovals: (actionId: string) => void;
}

export function RunDetailDrawer({
  agents,
  locale,
  onOpenApprovals,
}: RunDetailDrawerProps): React.JSX.Element {
  const { translate: t, selectedRun, steps, actions } = agents;
  const cancellable = selectedRun !== null && ACTIVE_RUN_STATUSES.includes(selectedRun.status);
  const approvalActionId =
    actions.find((action) => action.status === "proposed")?.id ?? actions[0]?.id ?? null;

  return (
    <Sheet
      open={agents.selectedRunId !== null}
      onOpenChange={(open) => {
        if (!open) agents.selectRun(null);
      }}
    >
      <SheetContent side="end" className="w-full sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{t("runs.detailTitle")}</SheetTitle>
          <SheetDescription>
            {selectedRun
              ? `${t(tierLabelKey(selectedRun.tier))} · ${t(runStatusLabelKey(selectedRun.status))}`
              : t("runs.noSelection")}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-6">
          {agents.detailErrorText ? (
            <ErrorPanel
              title={t("runs.errorTitle")}
              message={agents.detailErrorText}
              retryLabel={t("common.retry")}
              onRetry={agents.retryRuns}
            />
          ) : agents.detailLoading && selectedRun === null ? (
            <LoadingPanel label={t("common.loading")} />
          ) : selectedRun === null ? (
            <p className="text-sm text-muted-foreground">{t("runs.selectHint")}</p>
          ) : (
            <>
              <RunDetailHeader run={selectedRun} translate={t} locale={locale} />
              <RunDetailEvidence run={selectedRun} translate={t} locale={locale} />
              <RunDetailTimeline steps={steps} translate={t} locale={locale} />
              <RunDetailRecommendation run={selectedRun} translate={t} />

              <section aria-labelledby="run-actions" className="flex flex-col gap-3">
                <h2 id="run-actions" className="text-base font-semibold">
                  {t("runs.actionsTitle")}
                </h2>
                {actions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("runs.noActions")}</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {actions.map((action) => (
                      <RunDetailActionCard
                        key={action.id}
                        action={action}
                        translate={t}
                        locale={locale}
                        onOpenApprovals={onOpenApprovals}
                      />
                    ))}
                  </ul>
                )}
              </section>

              {cancellable ? <RunDetailCancel agents={agents} /> : null}
              <RunDetailNextStep
                run={selectedRun}
                actionCount={actions.length}
                approvalActionId={approvalActionId}
                agents={agents}
                onOpenApprovals={onOpenApprovals}
              />
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
