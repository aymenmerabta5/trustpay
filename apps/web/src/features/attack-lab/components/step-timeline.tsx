"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import {
  decisionOf,
  eventDefenseCodes,
  eventLayerIds,
  formatLabDate,
  isKnownDefenseLayer,
  type LabDecision,
  type LabRunEvent,
} from "../model";

const DECISION_VARIANT: Record<LabDecision, "default" | "secondary" | "destructive" | "outline"> = {
  allowed: "default",
  challenged: "secondary",
  held: "outline",
  blocked: "destructive",
};

export function StepTimeline({
  events,
  pending,
}: {
  events: readonly LabRunEvent[];
  pending: boolean;
}): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  const steps = events.filter((event) => event.kind === "step");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("timelineTitle")}</CardTitle>
        <CardDescription>{t("timelineDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        {steps.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("noStepsTitle")}</EmptyTitle>
              <EmptyDescription>{t("noStepsDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ol className="relative flex flex-col gap-2">
            {steps.map((event, index) => {
              const decision = decisionOf(event);
              const isLatest = pending && index === steps.length - 1;
              const layers = eventLayerIds(event);
              const codes = eventDefenseCodes(event);
              return (
                <li
                  key={event.id}
                  className={cn(
                    "flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm transition-opacity duration-300",
                    isLatest && "motion-safe:animate-pulse",
                  )}
                >
                  <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                    #
                    {typeof event.meta["stepIndex"] === "number"
                      ? event.meta["stepIndex"]
                      : index + 1}
                  </span>
                  {decision ? (
                    <Badge variant={DECISION_VARIANT[decision]}>
                      {t(`decisions.${decision}` as never)}
                    </Badge>
                  ) : null}
                  {layers.map((layer) => (
                    <Badge key={layer} variant={decision === "allowed" ? "outline" : "secondary"}>
                      {isKnownDefenseLayer(layer) ? t(`layers.${layer}` as never) : layer}
                    </Badge>
                  ))}
                  <span className="min-w-0 flex-1 text-foreground">{event.message}</span>
                  {codes.length > 0 ? (
                    <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                      {codes.join(", ")}
                    </span>
                  ) : null}
                  <time className="text-xs text-muted-foreground" dateTime={event.createdAt}>
                    {formatLabDate(event.createdAt, locale)}
                  </time>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
