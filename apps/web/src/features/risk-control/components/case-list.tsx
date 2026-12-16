"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { queueDecisionLabelKey, queueStatusLabelKey, queueStatusTone } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { AnalystQueueFilters } from "../types";
import type { CaseQueueViewProps } from "../use-cases";
import { EmptyPanel, ErrorPanel, LoadingPanel, ToneBadge, formatTimestamp } from "./shared";

const STATUS_FILTERS: readonly {
  key: string;
  value: AnalystQueueFilters;
}[] = [
  { key: "all", value: {} },
  { key: "pending", value: { status: "pending" } },
  { key: "in_review", value: { status: "in_review" } },
  { key: "decided", value: { status: "decided" } },
  { key: "escalated", value: { status: "escalated" } },
  { key: "expired", value: { status: "expired" } },
];

function sameFilter(left: AnalystQueueFilters, right: AnalystQueueFilters): boolean {
  return (left.status ?? null) === (right.status ?? null);
}

/** Left column: status filters and the flagged transactions, newest first. */
export function CaseList({
  queue,
  translate,
  locale,
  onSelect,
}: {
  queue: CaseQueueViewProps;
  translate: RiskControlTranslate;
  locale: string;
  onSelect: (queueId: string | null) => void;
}): React.JSX.Element {
  const t = translate;
  const selectedId = queue.selected?.id ?? null;
  return (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle as="h2">{t("cases.listTitle")}</CardTitle>
        <CardDescription>{t("cases.filterStatus")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("cases.filterStatus")}>
          {STATUS_FILTERS.map((filter) => {
            const active = sameFilter(queue.filters, filter.value);
            return (
              <Button
                key={filter.key}
                type="button"
                size="sm"
                variant={active ? "default" : "outline"}
                aria-pressed={active}
                onClick={() => queue.setFilters(filter.value)}
              >
                {filter.key === "all" ? t("cases.allStatuses") : t(queueStatusLabelKey(filter.key))}
              </Button>
            );
          })}
        </div>

        {queue.isLoading ? (
          <LoadingPanel label={t("common.loading")} />
        ) : queue.loadErrorText ? (
          <ErrorPanel
            title={t("cases.errorTitle")}
            message={queue.loadErrorText}
            retryLabel={t("common.retry")}
            onRetry={queue.retry}
          />
        ) : queue.items.length === 0 ? (
          <EmptyPanel title={t("cases.empty")} />
        ) : (
          <ul className="flex flex-col gap-2">
            {queue.items.map((item) => {
              const isSelected = item.id === selectedId;
              return (
                <li key={item.id} className="rounded-lg border border-border bg-card">
                  <button
                    type="button"
                    aria-expanded={isSelected}
                    aria-controls={isSelected ? `case-${item.id}` : undefined}
                    onClick={() => onSelect(isSelected ? null : item.id)}
                    className="flex w-full flex-col gap-2 rounded-lg p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-sm font-semibold" dir="ltr">
                        {item.txnId}
                      </span>
                      <ToneBadge tone={queueStatusTone(item.status)}>
                        {t(queueStatusLabelKey(item.status))}
                      </ToneBadge>
                      <ToneBadge tone={item.decision === "block" ? "danger" : "info"}>
                        {t(queueDecisionLabelKey(item.decision))}
                      </ToneBadge>
                      {item.disposition ? (
                        <ToneBadge tone="muted">
                          {item.dispositionSource === "simulated"
                            ? `${t("cases.simulated")} · ${item.disposition}`
                            : item.disposition}
                        </ToneBadge>
                      ) : null}
                    </span>
                    <span className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="tabular-nums">
                        {t("cases.score")}: {item.score !== null ? item.score.toFixed(4) : "—"}
                      </span>
                      <span className="tabular-nums">
                        {t("cases.priority")}: {item.priority}
                      </span>
                      {item.slaDueAt ? (
                        <span>
                          {t("cases.slaDue")}{" "}
                          <time dateTime={item.slaDueAt} className="tabular-nums">
                            {formatTimestamp(item.slaDueAt, locale)}
                          </time>
                        </span>
                      ) : null}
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
