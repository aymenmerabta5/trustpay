"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AgentRunViewProps } from "../use-agent-run";
import { AgentRunsTable } from "./agent-runs-table";
import { Tier3SweepForm } from "./tier3-sweep-form";

/**
 * Agents tab: filtered Tier 2/3 runs, the run drawer entry points, manual Tier 2
 * investigation for queue subjects and the Tier 3 sweep form. Dispatch and
 * execution adapters may be absent in this deployment; the server refusal is
 * surfaced verbatim instead of pretending a run started.
 */
export function AgentsPanel({
  agents,
  locale,
}: {
  agents: AgentRunViewProps;
  locale: string;
}): React.JSX.Element {
  const t = agents.translate;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="gap-1">
          <CardTitle as="h2">{t("runs.title")}</CardTitle>
          <CardDescription>{t("runs.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <AgentRunsTable agents={agents} locale={locale} />
          {agents.requestedRun ? (
            <p role="status" className="text-sm text-success">
              {t("runs.investigate")}:{" "}
              <span className="font-mono text-xs">{agents.requestedRun.id}</span>
            </p>
          ) : null}
          {agents.sweptRun ? (
            <p role="status" className="text-sm text-success">
              {t("runs.startSweep")}:{" "}
              <span className="font-mono text-xs">{agents.sweptRun.id}</span>
            </p>
          ) : null}
          {agents.mutationErrorText ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("errors.actionTitle")}</AlertTitle>
              <AlertDescription>{agents.mutationErrorText}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
      <Tier3SweepForm agents={agents} />
    </div>
  );
}
