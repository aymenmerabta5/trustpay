"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { AnalystQueueFilters } from "../queries";
import type { RiskTranslate } from "../translations";
import type { AnalystQueueItem } from "../types";
import { QueueFilters } from "./queue-filters";
import { QueueListItem } from "./queue-list-item";

export interface ModelQueueProps {
  items: readonly AnalystQueueItem[];
  selectedId: string | null;
  isLoading: boolean;
  loadErrorText: string | null;
  filters: AnalystQueueFilters;
  translate: RiskTranslate;
  locale: string;
  onFilterChange(filters: AnalystQueueFilters): void;
  onSelect(item: AnalystQueueItem): void;
  onRetry(): void;
}

/** C1 analyst queue: filters, load states and the selectable entries. */
export function ModelQueue({
  items,
  selectedId,
  isLoading,
  loadErrorText,
  filters,
  translate,
  locale,
  onFilterChange,
  onSelect,
  onRetry,
}: ModelQueueProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader className="gap-3">
        <CardTitle as="h2">{translate("queue.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{translate("queue.description")}</p>
        <QueueFilters filters={filters} translate={translate} onFilterChange={onFilterChange} />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loadErrorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("queue.errorTitle")}</AlertTitle>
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
              {Array.from({ length: 5 }).map((_, index) => (
                <li key={index} className="flex flex-wrap items-center gap-2 px-2 py-3">
                  <Skeleton className="h-5 w-14 rounded-full" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="ms-auto h-3 w-16" />
                </li>
              ))}
            </ul>
          </div>
        ) : items.length === 0 && !loadErrorText ? (
          <p className="text-sm text-muted-foreground">{translate("queue.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {items.map((item) => (
              <QueueListItem
                key={item.id}
                item={item}
                selectedId={selectedId}
                translate={translate}
                locale={locale}
                onSelect={onSelect}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
