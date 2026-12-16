"use client";

import type * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { approverRoleOf, tabMessageKey } from "./model";
import type { RiskControlTab } from "./types";
import type { AgentRunViewProps } from "./use-agent-run";
import { useAgentRunCommands } from "./use-agent-run-commands";
import { useAgentRuns } from "./use-agent-runs";
import { useApprovals } from "./use-approvals";
import { useControls } from "./use-controls";
import { useLiveFeed } from "./use-live-feed";
import { useMissionControl } from "./use-mission-control";
import { useNextActionNavigation } from "./use-next-action-navigation";
import { useNextActions } from "./use-next-actions";
import { AgentsPanel } from "./components/agents-panel";
import { ApprovalInbox } from "./components/approval-inbox";
import { AuditPanel } from "./components/audit-panel";
import { CasesWorkspace } from "./cases-workspace";
import { ControlsPanel } from "./components/controls-panel";
import { LiveFeed } from "./components/live-feed";
import { MissionControlHeader } from "./components/mission-control-header";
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
  "cases",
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
  const openNextAction = useNextActionNavigation({
    mission,
    approvals,
    selectRun: agents.selectRun,
  });
  const t = mission.translate;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <MissionControlHeader translate={t} />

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

        <TabsContent value="cases">
          <CasesWorkspace
            role={role}
            translate={t}
            locale={mission.locale}
            onOpenRun={(runId) => {
              agents.selectRun(runId);
              mission.setActiveTab("agents");
            }}
          />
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
