"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MonitoringMessageKey, MonitoringModel } from "./monitoring-types";

function metric(value: number | undefined): string {
  return value !== undefined && Number.isFinite(value) ? value.toFixed(4) : "—";
}

/** Champion/challenger registry with shadow, activate and rollback actions. */
export function MonitoringModels({
  translate,
  models,
  pending,
  onActivate,
  onShadow,
  onRollback,
}: {
  translate: (key: MonitoringMessageKey) => string;
  models: readonly MonitoringModel[];
  pending: boolean;
  onActivate: (modelId: string) => void;
  onShadow: (modelId: string) => void;
  onRollback: () => void;
}): React.JSX.Element {
  const champion = models.find((model) => model.status === "champion") ?? null;
  const challenger = models.find((model) => model.status === "challenger") ?? null;
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <CardTitle as="h2">{translate("monitoring.modelsTitle")}</CardTitle>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || !champion}
          onClick={onRollback}
        >
          {translate("monitoring.rollback")}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {models.length === 0 ? (
          <p className="text-sm text-muted-foreground">{translate("monitoring.noModels")}</p>
        ) : (
          models.map((model) => (
            <div
              key={model.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <Badge variant={model.status === "champion" ? "default" : "secondary"}>
                    {model.status}
                  </Badge>
                  <span className="text-sm font-medium">{model.modelVersion}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {model.modelName} · review {metric(model.thresholds["review"])} / block{" "}
                  {metric(model.thresholds["block"])}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {model.status === "candidate" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => onShadow(model.id)}
                  >
                    {translate("monitoring.shadow")}
                  </Button>
                ) : null}
                {model.status === "challenger" ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={pending}
                    onClick={() => onActivate(model.id)}
                  >
                    {translate("monitoring.activate")}
                  </Button>
                ) : null}
              </div>
            </div>
          ))
        )}
        {champion ? (
          <p className="text-xs text-muted-foreground">
            {translate("monitoring.champion")}: {champion.modelVersion}
          </p>
        ) : null}
        {challenger ? (
          <p className="text-xs text-muted-foreground">
            {translate("monitoring.challenger")}: {challenger.modelVersion}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
