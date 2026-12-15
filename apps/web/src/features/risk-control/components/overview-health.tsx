"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinorAmount } from "../model";
import type { RiskControlTab } from "../types";
import type { LiveFeedViewProps } from "../use-live-feed";
import type { MissionControlViewProps } from "../use-mission-control";
import { EventRow } from "./event-row";
import { feedEmptyText } from "./feed-status-text";
import { ToneBadge } from "./shared";

function feedTone(status: LiveFeedViewProps["status"]) {
  switch (status) {
    case "live":
      return "success" as const;
    case "polling":
      return "warning" as const;
    case "paused":
      return "muted" as const;
    case "connecting":
      return "info" as const;
    default:
      return "danger" as const;
  }
}

/** Control-state health and the live preview, side by side on Overview. */
export function OverviewHealth({
  mission,
  feed,
  onOpenTab,
  onOpenRun,
}: {
  mission: MissionControlViewProps;
  feed: LiveFeedViewProps;
  onOpenTab: (tab: RiskControlTab) => void;
  onOpenRun: (runId: string) => void;
}): React.JSX.Element {
  const t = mission.translate;
  const state = mission.state;
  const recentEvents = feed.events.slice(-5).reverse();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle as="h2">{t("control.title")}</CardTitle>
              <CardDescription>{t("control.description")}</CardDescription>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => onOpenTab("controls")}>
              {t("overview.viewAll")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {state ? (
            <div className="flex flex-wrap gap-2">
              <ToneBadge tone={state.agentsEnabled ? "success" : "danger"}>
                {t("control.agentsEnabled")}:{" "}
                {state.agentsEnabled ? t("feed.status.live") : t("feed.status.offline")}
              </ToneBadge>
              <ToneBadge tone={state.tier2Enabled ? "success" : "muted"}>
                {t("control.tier2Enabled")}
              </ToneBadge>
              <ToneBadge tone={state.tier3Enabled ? "success" : "muted"}>
                {t("control.tier3Enabled")}
              </ToneBadge>
              <ToneBadge tone={state.actionsEnabled ? "success" : "danger"}>
                {t("control.actionsEnabled")}:{" "}
                {state.actionsEnabled ? t("feed.status.live") : t("feed.status.offline")}
              </ToneBadge>
              <ToneBadge tone={state.autoDispatchEnabled ? "info" : "muted"}>
                {t("control.autoDispatchEnabled")}
              </ToneBadge>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t("control.version")}</dt>
            <dd className="font-mono tabular-nums">{state?.version ?? "—"}</dd>
            <dt className="text-muted-foreground">{t("control.maxConcurrentRuns")}</dt>
            <dd className="tabular-nums">{state?.maxConcurrentRuns ?? "—"}</dd>
            <dt className="text-muted-foreground">{t("control.maxRunsPerHour")}</dt>
            <dd className="tabular-nums">{state?.maxRunsPerHour ?? "—"}</dd>
            <dt className="text-muted-foreground">{t("control.spentToday")}</dt>
            <dd className="tabular-nums">
              {state ? formatMinorAmount(state.spentTodayMinor, mission.locale) : "—"}
            </dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle as="h2">{t("feed.title")}</CardTitle>
              <CardDescription>{t("feed.description")}</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <ToneBadge tone={feedTone(feed.status)}>{t(`feed.status.${feed.status}`)}</ToneBadge>
              <Button type="button" size="sm" variant="outline" onClick={() => onOpenTab("live")}>
                {t("overview.viewAll")}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {recentEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {feedEmptyText(feed.status, feed.bufferedCount, t)}
            </p>
          ) : (
            <ul aria-label={t("feed.title")} className="flex flex-col gap-2">
              {recentEvents.map((event) => (
                <li key={event.id} className="min-w-0">
                  <EventRow
                    event={event}
                    translate={t}
                    locale={mission.locale}
                    onOpenRun={onOpenRun}
                    compact
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
