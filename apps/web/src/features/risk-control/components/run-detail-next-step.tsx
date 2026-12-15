"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { RiskControlMessageKey } from "../translations";
import type { RiskAgentRun } from "../types";
import type { AgentRunViewProps } from "../use-agent-run";
import { ToneBadge } from "./shared";

/** Plan §4.9: one deterministic primary next step for the selected run. */
export function nextStepKey(run: RiskAgentRun, actionCount: number): RiskControlMessageKey {
  switch (run.status) {
    case "waiting_approval":
      return "nextActions.kind.approval";
    case "completed":
      return actionCount > 0 ? "nextActions.kind.approval" : "common.close";
    case "failed":
    case "cancelled":
    case "expired":
      return "runs.investigate";
    default:
      return "runs.cancel";
  }
}

export function RunDetailNextStep({
  run,
  actionCount,
  agents,
  onOpenApprovals,
}: {
  run: RiskAgentRun;
  actionCount: number;
  agents: AgentRunViewProps;
  onOpenApprovals: () => void;
}): React.JSX.Element {
  const t = agents.translate;
  const step = nextStepKey(run, actionCount);
  const canInvestigate =
    step === "runs.investigate" && run.subjectType === "queue" && run.subjectId;
  return (
    <section aria-labelledby="run-next-step" className="flex flex-col gap-3">
      <h2 id="run-next-step" className="text-base font-semibold">
        {t("nextActions.title")}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone="info">{t(step)}</ToneBadge>
        {step === "nextActions.kind.approval" ? (
          <Button type="button" size="sm" onClick={onOpenApprovals}>
            {t("approvals.approve")}
          </Button>
        ) : null}
        {canInvestigate ? (
          <Button
            type="button"
            size="sm"
            disabled={agents.pending}
            onClick={() => {
              void agents.investigate(run.subjectId as string);
            }}
          >
            {t("runs.investigate")}
          </Button>
        ) : null}
      </div>
      {agents.mutationErrorText ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.actionTitle")}</AlertTitle>
          <AlertDescription>{agents.mutationErrorText}</AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}
