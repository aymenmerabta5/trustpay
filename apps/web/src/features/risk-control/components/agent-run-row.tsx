"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import {
  formatMinorAmount,
  runStatusLabelKey,
  runStatusTone,
  tierLabelKey,
  triggerLabelKey,
} from "../model";
import type { RiskAgentRun } from "../types";
import type { AgentRunViewProps } from "../use-agent-run";
import { ToneBadge, formatTimestamp } from "./shared";

/** One run row: subject, tier/trigger/status, cost and the three row actions. */
export function AgentRunRow({
  run,
  agents,
  locale,
}: {
  run: RiskAgentRun;
  agents: AgentRunViewProps;
  locale: string;
}): React.JSX.Element {
  const t = agents.translate;
  return (
    <TableRow>
      <TableCell className="min-w-0 break-all">
        {run.subjectType ?? "—"} / {run.subjectId ?? "—"}
      </TableCell>
      <TableCell>{t(tierLabelKey(run.tier))}</TableCell>
      <TableCell>{t(triggerLabelKey(run.trigger))}</TableCell>
      <TableCell>
        <ToneBadge tone={runStatusTone(run.status)}>{t(runStatusLabelKey(run.status))}</ToneBadge>
      </TableCell>
      <TableCell>
        <time dateTime={run.createdAt} className="tabular-nums">
          {formatTimestamp(run.createdAt, locale)}
        </time>
      </TableCell>
      <TableCell className="tabular-nums">
        {formatMinorAmount(run.usage.costMinor, locale)}
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => agents.selectRun(run.id)}
          >
            {t("common.open")}
          </Button>
          {/* Cancelling is a reviewed decision with a mandatory reason: it
              lives in the run drawer (`RunDetailCancel`), never as a one-click
              row action that only opened the drawer. */}
          {run.subjectType === "queue" && run.subjectId ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={agents.pending}
              onClick={() => {
                void agents.investigate(run.subjectId as string);
              }}
            >
              {t("runs.investigate")}
            </Button>
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  );
}
