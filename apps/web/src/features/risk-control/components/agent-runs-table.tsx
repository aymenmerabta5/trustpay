"use client";

import type * as React from "react";
import {
  Table,
  TableBody,
  TableCaption,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { runStatusLabelKey } from "../model";
import type { RiskAgentRunStatus } from "../types";
import type { AgentRunViewProps } from "../use-agent-run";
import { FilterSelect, withRunFilter } from "./agent-run-filters";
import { AgentRunRow } from "./agent-run-row";
import { EmptyPanel, ErrorPanel, LoadingPanel } from "./shared";

const RUN_STATUSES: readonly RiskAgentRunStatus[] = [
  "queued",
  "dispatching",
  "running",
  "waiting_approval",
  "completed",
  "failed",
  "cancelled",
  "expired",
];

export interface AgentRunsTableProps {
  agents: AgentRunViewProps;
  locale: string;
}

/** Filterable run ledger; row actions live in `AgentRunRow`. */
export function AgentRunsTable({ agents, locale }: AgentRunsTableProps): React.JSX.Element {
  const t = agents.translate;
  const tierItems = [
    { value: "", label: t("runs.allTiers") },
    { value: "tier2", label: t("tier.tier2") },
    { value: "tier3", label: t("tier.tier3") },
  ];
  const statusItems = [
    { value: "", label: t("runs.allStatuses") },
    ...RUN_STATUSES.map((status) => ({ value: status, label: t(runStatusLabelKey(status)) })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <FilterSelect
          label={t("runs.filterTier")}
          items={tierItems}
          value={agents.filters.tier ?? ""}
          onChange={(value) => agents.setFilters(withRunFilter(agents.filters, "tier", value))}
        />
        <FilterSelect
          label={t("runs.filterStatus")}
          items={statusItems}
          value={agents.filters.status ?? ""}
          onChange={(value) => agents.setFilters(withRunFilter(agents.filters, "status", value))}
        />
      </div>

      {agents.runsErrorText ? (
        <ErrorPanel
          title={t("runs.errorTitle")}
          message={agents.runsErrorText}
          retryLabel={t("common.retry")}
          onRetry={agents.retryRuns}
        />
      ) : agents.runsLoading ? (
        <LoadingPanel label={t("common.loading")} />
      ) : agents.runs.length === 0 ? (
        <EmptyPanel title={t("runs.empty")} />
      ) : (
        <Table>
          <TableCaption>{t("runs.selectHint")}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t("runs.subject")}</TableHead>
              <TableHead scope="col">{t("runs.tier")}</TableHead>
              <TableHead scope="col">{t("runs.triggerLabel")}</TableHead>
              <TableHead scope="col">{t("runs.status")}</TableHead>
              <TableHead scope="col">{t("runs.createdAt")}</TableHead>
              <TableHead scope="col">{t("runs.cost")}</TableHead>
              <TableHead scope="col">{t("common.open")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {agents.runs.map((run) => (
              <AgentRunRow key={run.id} run={run} agents={agents} locale={locale} />
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
