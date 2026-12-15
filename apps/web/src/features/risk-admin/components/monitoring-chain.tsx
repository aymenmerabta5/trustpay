"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  MonitoringChainVerification,
  MonitoringFailsafeEvent,
  MonitoringMessageKey,
} from "./monitoring-types";

/** Audit-chain verification result plus recent fail-safe (degraded) events. */
export function MonitoringChain({
  translate,
  verification,
  failsafeEvents,
  pending,
  onVerify,
}: {
  translate: (key: MonitoringMessageKey) => string;
  verification: MonitoringChainVerification | null;
  failsafeEvents: readonly MonitoringFailsafeEvent[];
  pending: boolean;
  onVerify: () => void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <CardTitle as="h2">{translate("monitoring.chainTitle")}</CardTitle>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={onVerify}>
          {translate("monitoring.verify")}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {!verification ? (
          <p className="text-muted-foreground">{translate("monitoring.chainEmpty")}</p>
        ) : (
          <>
            <p className="flex items-center gap-2">
              {translate("monitoring.chainAnalyst")}:
              <Badge variant={verification.analyst.valid ? "default" : "destructive"}>
                {verification.analyst.valid
                  ? translate("monitoring.chainValid")
                  : translate("monitoring.chainInvalid")}
              </Badge>
              <span className="text-xs text-muted-foreground tabular-nums">
                {verification.chainLength.analyst} entries
              </span>
            </p>
            <p className="flex items-center gap-2">
              {translate("monitoring.chainInputs")}:
              <Badge variant={verification.decisionInputs.valid ? "default" : "destructive"}>
                {verification.decisionInputs.valid
                  ? translate("monitoring.chainValid")
                  : translate("monitoring.chainInvalid")}
              </Badge>
              <span className="text-xs text-muted-foreground tabular-nums">
                {verification.chainLength.decisionInputs} entries
              </span>
            </p>
          </>
        )}
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <h3 className="text-sm font-medium">{translate("monitoring.failsafeTitle")}</h3>
          {failsafeEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">{translate("monitoring.noFailsafe")}</p>
          ) : (
            failsafeEvents.map((event) => (
              <div
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2 text-xs"
              >
                <span className="font-medium">
                  {event.mode} · {event.decision}
                </span>
                <span className="text-muted-foreground">
                  {event.action} · {event.amountMinor} minor · {event.latencyMs}ms
                </span>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
