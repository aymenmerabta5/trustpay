"use client";

import type * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ControlsViewProps } from "../use-controls";
import { ControlStateForm } from "./control-state-form";
import { ErrorPanel, LoadingPanel, ToneBadge, formatTimestamp } from "./shared";

/**
 * Controls tab: kill switches, concurrency caps and the daily budget, edited
 * with the optimistic `version` token and a mandatory audit reason. A conflict
 * (someone else saved first) comes back as the server error and the form is
 * re-seeded from the new state by the hook.
 */
export function ControlsPanel({ controls }: ControlsPanelProps): React.JSX.Element {
  const t = controls.translate;
  const state = controls.state;
  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle as="h2">{t("control.title")}</CardTitle>
          <CardDescription>{t("control.description")}</CardDescription>
        </div>
        {state ? (
          <dl className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">{t("control.version")}</dt>
              <dd className="font-mono tabular-nums">{state.version}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">{t("control.updatedBy")}</dt>
              <dd className="font-mono text-xs">{state.updatedBy}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">{t("control.updatedAt")}</dt>
              <dd>
                <time dateTime={state.updatedAt} className="tabular-nums">
                  {formatTimestamp(state.updatedAt, controls.locale)}
                </time>
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">{t("control.spentToday")}</dt>
              <dd className="tabular-nums">{controls.spentTodayText ?? "—"}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="text-muted-foreground">{t("control.dailyBudget")}</dt>
              <dd className="tabular-nums">{controls.dailyBudgetText ?? "—"}</dd>
            </div>
          </dl>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {controls.loadErrorText ? (
          <ErrorPanel
            title={t("control.errorTitle")}
            message={controls.loadErrorText}
            retryLabel={t("common.retry")}
            onRetry={controls.retry}
          />
        ) : controls.isLoading ? (
          <LoadingPanel label={t("common.loading")} />
        ) : state ? (
          <>
            <div className="flex flex-wrap gap-2">
              <ToneBadge tone={state.agentsEnabled ? "success" : "danger"}>
                {t("control.agentsEnabled")}:{" "}
                {state.agentsEnabled ? t("feed.status.live") : t("feed.status.offline")}
              </ToneBadge>
              <ToneBadge tone={state.actionsEnabled ? "success" : "danger"}>
                {t("control.actionsEnabled")}:{" "}
                {state.actionsEnabled ? t("feed.status.live") : t("feed.status.offline")}
              </ToneBadge>
            </div>
            <ControlStateForm controls={controls} />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

export interface ControlsPanelProps {
  controls: ControlsViewProps;
}
