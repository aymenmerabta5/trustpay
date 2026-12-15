"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MonitoringMessageKey, MonitoringSnapshot } from "./monitoring-types";

function Tile({ label, value }: { label: string; value: string | number }): React.JSX.Element {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function metric(value: number, digits = 4): string {
  return Number.isFinite(value) ? value.toFixed(digits) : "—";
}

function rate(value: number): string {
  return Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "—";
}

export function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "alert") return "destructive";
  if (status === "watch") return "secondary";
  if (status === "insufficient_data") return "outline";
  return "default";
}

/** Latest drift snapshot: feature/score/calibration/review-rate metrics. */
export function MonitoringSummary({
  translate,
  snapshot,
  pending,
  onRun,
}: {
  translate: (key: MonitoringMessageKey) => string;
  snapshot: MonitoringSnapshot | null;
  pending: boolean;
  onRun: () => void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <CardTitle as="h2">{translate("monitoring.title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{translate("monitoring.description")}</p>
        </div>
        <Button type="button" size="sm" disabled={pending} onClick={onRun}>
          {pending ? translate("monitoring.running") : translate("monitoring.run")}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!snapshot ? (
          <p className="text-sm text-muted-foreground">{translate("monitoring.noSnapshot")}</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {translate("monitoring.status")}
              </span>
              <Badge variant={statusVariant(snapshot.status)}>{snapshot.status}</Badge>
              <span className="text-xs text-muted-foreground tabular-nums">
                {snapshot.capturedAt} · {snapshot.windowMinutes}min
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Tile label={translate("monitoring.assessments")} value={snapshot.assessmentCount} />
              <Tile label={translate("monitoring.scorePsi")} value={metric(snapshot.scorePsi)} />
              <Tile label={translate("monitoring.scoreKs")} value={metric(snapshot.scoreKs)} />
              <Tile
                label={translate("monitoring.calibrationEce")}
                value={metric(snapshot.calibrationEce)}
              />
              <Tile
                label={translate("monitoring.calibrationBrier")}
                value={metric(snapshot.calibrationBrier)}
              />
              <Tile
                label={translate("monitoring.reviewRate")}
                value={`${rate(snapshot.reviewRate)} (${rate(snapshot.reviewRateDrift)})`}
              />
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  );
}
