"use client";

import type * as React from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { RiskNextAction } from "../types";
import type { NextActionsViewProps } from "../use-next-actions";
import { EmptyPanel, ErrorPanel, LoadingPanel, ToneBadge, formatTimestamp } from "./shared";

/**
 * Deterministic next-action queue (plan §4.9). Ordering comes from the pure
 * model, not from an LLM; each row has one deep link or one in-page action.
 */

export interface NextActionsPanelProps {
  actions: NextActionsViewProps;
  locale: string;
  onOpen: (item: RiskNextAction) => void;
  limit?: number;
  compact?: boolean;
}

export function NextActionsPanel({
  actions,
  locale,
  onOpen,
  limit,
  compact = false,
}: NextActionsPanelProps): React.JSX.Element {
  const items = limit === undefined ? actions.items : actions.items.slice(0, limit);
  return (
    <Card>
      <CardHeader>
        <CardTitle as={compact ? "h3" : "h2"}>{actions.translate("nextActions.title")}</CardTitle>
        {actions.loadErrorText ? null : (
          <CardDescription>{actions.translate("nextActions.priority")}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {actions.loadErrorText ? (
          <ErrorPanel
            title={actions.translate("nextActions.errorTitle")}
            message={actions.loadErrorText}
            retryLabel={actions.translate("common.retry")}
            onRetry={actions.retry}
          />
        ) : actions.isLoading ? (
          <LoadingPanel label={actions.translate("common.loading")} />
        ) : items.length === 0 ? (
          <EmptyPanel title={actions.translate("nextActions.empty")} />
        ) : (
          <ol className="flex flex-col gap-2">
            {items.map((item, index) => {
              const href = item.href?.startsWith("/") ? item.href : null;
              return (
                <li
                  key={item.id}
                  className="flex min-w-0 flex-wrap items-start gap-3 rounded-md border border-border bg-card p-3"
                >
                  <span
                    aria-hidden
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums text-muted-foreground"
                  >
                    {index + 1}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ToneBadge tone={item.kind === "approval" ? "warning" : "info"}>
                        {actions.labelOf(item)}
                      </ToneBadge>
                      <time
                        dateTime={item.createdAt}
                        className="text-xs tabular-nums text-muted-foreground"
                      >
                        {formatTimestamp(item.createdAt, locale)}
                      </time>
                    </div>
                    <span className="text-sm font-medium leading-6">{item.title}</span>
                    {item.summary && item.summary !== item.title ? (
                      <span className="text-sm leading-6 text-muted-foreground">
                        {item.summary}
                      </span>
                    ) : null}
                  </div>
                  {href ? (
                    <Link
                      href={href}
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                    >
                      {actions.translate("nextActions.open")}
                      <span className="sr-only">: {item.title}</span>
                    </Link>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onOpen(item)}
                      aria-label={`${actions.translate("nextActions.open")}: ${item.title}`}
                    >
                      {actions.translate("nextActions.open")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
