"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { decisionMessageKey, eventAmount, formatEventTime, formatRiskAmount } from "../model";
import type { RiskTranslate } from "../translations";
import type { RiskEvent } from "../types";

export interface FraudQueueProps {
  items: readonly RiskEvent[];
  selectedId: string | null;
  isLoading: boolean;
  loadErrorText: string | null;
  translate: RiskTranslate;
  locale: string;
  onSelect(event: RiskEvent): void;
  onRetry(): void;
}

function decisionVariant(decision: string): "destructive" | "secondary" | "outline" | "default" {
  switch (decision) {
    case "block":
      return "destructive";
    case "hold":
      return "secondary";
    case "challenge":
      return "outline";
    default:
      return "default";
  }
}

export function FraudQueue({
  items,
  selectedId,
  isLoading,
  loadErrorText,
  translate,
  locale,
  onSelect,
  onRetry,
}: FraudQueueProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("fraud.title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loadErrorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("fraud.errorTitle")}</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <span>{loadErrorText}</span>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                {translate("common.retry")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {isLoading ? (
          <div aria-busy="true">
            <span role="status" className="sr-only">
              {translate("common.loading")}
            </span>
            <ul className="flex flex-col divide-y divide-border">
              {Array.from({ length: 4 }).map((_, index) => (
                <li key={index} className="flex flex-wrap items-center gap-3 px-2 py-3">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="ms-auto h-3 w-16" />
                </li>
              ))}
            </ul>
          </div>
        ) : items.length === 0 && !loadErrorText ? (
          <p className="text-sm text-muted-foreground">{translate("fraud.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {items.map((item) => {
              const amount = eventAmount(item);
              const isSelected = item.id === selectedId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelect(item)}
                    className="flex w-full flex-wrap items-center gap-3 px-2 py-3 text-start transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-muted"
                  >
                    <Badge variant={decisionVariant(item.decision)}>
                      {translate(decisionMessageKey(item.decision))}
                    </Badge>
                    <span className="text-sm font-medium tabular-nums">
                      {translate("fraud.score")}: {item.score}
                    </span>
                    {amount ? (
                      <span className="text-sm tabular-nums">
                        {formatRiskAmount(amount, locale)}
                      </span>
                    ) : (
                      <span className="max-w-56 truncate text-sm text-muted-foreground">
                        {item.subjectType}
                        {item.subjectId ? `: ${item.subjectId}` : ""}
                      </span>
                    )}
                    <span className="text-sm text-muted-foreground">{item.reason ?? "—"}</span>
                    <span className="ms-auto text-xs text-muted-foreground">
                      {formatEventTime(item.createdAt, locale)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
