"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { statusVariant } from "./monitoring-summary";
import type { MonitoringAlert, MonitoringMessageKey } from "./monitoring-types";

/** Dispatched drift alerts with an acknowledge action. */
export function MonitoringAlerts({
  translate,
  alerts,
  pending,
  onAcknowledge,
}: {
  translate: (key: MonitoringMessageKey) => string;
  alerts: readonly MonitoringAlert[];
  pending: boolean;
  onAcknowledge: (alertId: string) => void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("monitoring.alertsTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {alerts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{translate("monitoring.noAlerts")}</p>
        ) : (
          alerts.map((alert) => (
            <div
              key={alert.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <Badge variant={statusVariant(alert.level)}>{alert.level}</Badge>
                  <span className="text-sm font-medium">{alert.metric}</span>
                </div>
                <span className="text-xs text-muted-foreground">{alert.message}</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => onAcknowledge(alert.id)}
              >
                {translate("monitoring.acknowledge")}
              </Button>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
