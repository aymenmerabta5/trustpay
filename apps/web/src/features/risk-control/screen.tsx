"use client";

import type * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { approverRoleOf, tabMessageKey } from "./model";
import type { RiskControlTab, RiskNextAction } from "./types";
import type { AgentRunViewProps } from "./use-agent-run";
import { useAgentRunCommands } from "./use-agent-run-commands";
import { useAgentRuns } from "./use-agent-runs";
import { useApprovals } from "./use-approvals";
import { useControls } from "./use-controls";
import { useLiveFeed } from "./use-live-feed";
import { useMissionControl } from "./use-mission-control";
import { useNextActions } from "./use-next-actions";
import { AgentsPanel } from "./components/agents-panel";
import { ApprovalInbox } from "./components/approval-inbox";
import { AuditPanel } from "./components/audit-panel";
import { ControlsPanel } from "./components/controls-panel";
import { LiveFeed } from "./components/live-feed";
import { OverviewPanel } from "./components/overview-panel";
import { RunDetailDrawer } from "./components/run-detail-drawer";

/** Mission Control screen (plan §4): composes the feature hooks and hands
 * focused views their typed slices. Queries, forms and view state stay in the
 * hooks; views own tiny disclosure state. */

export interface RiskControlScreenProps {
  /** Better Auth staff role resolved by the route guard. */
  role: string | null;
}

/** Plan §4.3 tabs that have an honest view in this phase. */
const VISIBLE_TABS: readonly RiskControlTab[] = [
  "overview",
  "live",
  "approvals",
  "agents",
  "controls",
  "audit",
];

export function RiskControlScreen({ role }: RiskControlScreenProps): React.JSX.Element {
  const mission = useMissionControl();
  const feed = useLiveFeed();
  const runReads = useAgentRuns();
  const runCommands = useAgentRunCommands(runReads.selectedRunId);
  const agents: AgentRunViewProps = {
    ...runReads,
    ...runCommands,
    translate: mission.translate,
    selectRun: (runId) => {
      runCommands.resetMutationError();
      runReads.selectRun(runId);
    },
  };
  const approvals = useApprovals({ role: approverRoleOf(role) });
  const controls = useControls();
  const nextActions = useNextActions();
  const t = mission.translate;

  function openNextAction(item: RiskNextAction): void {
    switch (item.kind) {
      case "approval":
        if (item.actionId) approvals.select(item.actionId);
        mission.setActiveTab("approvals");
        break;
      case "failed_run":
      case "high_risk_case":
        if (item.runId) agents.selectRun(item.runId);
        mission.setActiveTab("agents");
        break;
      case "stale_control":
        mission.setActiveTab("controls");
        break;
      default:
        // SLA and drift rows link out through their href; without one, the
        // overview is the only honest destination in this phase.
        mission.setActiveTab("overview");
        break;
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
          {t("overview.title")}
        </h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          {t("overview.description")}
        </p>
      </header>

      <Tabs
        value={VISIBLE_TABS.includes(mission.activeTab) ? mission.activeTab : "overview"}
        onValueChange={(value) => mission.setActiveTab(value as RiskControlTab)}
      >
        <TabsList aria-label={t("overview.title")} className="flex-wrap">
          {VISIBLE_TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {t(tabMessageKey(tab))}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <OverviewPanel
            mission={mission}
            feed={feed}
            nextActions={nextActions}
            onOpenTab={mission.setActiveTab}
            onOpenRun={agents.selectRun}
            onOpenNextAction={openNextAction}
          />
        </TabsContent>

        <TabsContent value="live">
          <LiveFeed {...feed} translate={t} locale={mission.locale} onOpenRun={agents.selectRun} />
        </TabsContent>

        <TabsContent value="approvals">
          <ApprovalInbox {...approvals} locale={mission.locale} />
        </TabsContent>

        <TabsContent value="agents">
          <AgentsPanel agents={agents} locale={mission.locale} />
        </TabsContent>

        <TabsContent value="controls">
          <ControlsPanel controls={controls} />
        </TabsContent>

        <TabsContent value="audit">
          <AuditPanel mission={mission} />
        </TabsContent>
      </Tabs>

      <RunDetailDrawer
        agents={agents}
        locale={mission.locale}
        onOpenApprovals={(actionId) => {
          approvals.select(actionId);
          mission.setActiveTab("approvals");
          agents.selectRun(null);
        }}
      />
    </main>
  );
}
