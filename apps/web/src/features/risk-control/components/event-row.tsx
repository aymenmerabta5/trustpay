"use client";

import type * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { eventSubject } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskControlEvent } from "../types";
import { SeverityBadge, ToneBadge } from "./badges";
import { formatTimestamp } from "./formatting";
import { isSameOriginHref } from "./safe-href";

export interface EventRowProps {
  event: RiskControlEvent;
  translate: RiskControlTranslate;
  locale: string;
  onOpenRun?: (runId: string) => void;
  compact?: boolean;
}

/** One event: text severity first, then subject, cursor and time. */
export function EventRow({
  event,
  translate,
  locale,
  onOpenRun,
  compact = false,
}: EventRowProps): React.JSX.Element {
  const subject = eventSubject(event);
  return (
    <article
      aria-labelledby={`risk-event-${event.seq}-title`}
      className={cn(
        "flex min-w-0 flex-col gap-2 border-s-2 bg-card p-3",
        event.severity === "critical"
          ? "border-destructive"
          : event.severity === "warning"
            ? "border-warning"
            : "border-border",
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <SeverityBadge severity={event.severity} translate={translate} />
        <ToneBadge tone="muted">{translate(`events.${subject.type}`)}</ToneBadge>
        <span dir="ltr" className="font-mono text-xs text-muted-foreground">
          {translate("events.seq")} #{event.seq}
        </span>
        <time
          dateTime={event.createdAt}
          className="ms-auto text-xs tabular-nums text-muted-foreground"
        >
          {formatTimestamp(event.createdAt, locale)}
        </time>
      </div>
      <h3 id={`risk-event-${event.seq}-title`} className="text-sm font-semibold leading-6">
        {event.title}
      </h3>
      {!compact && event.summary ? (
        <p className="text-sm leading-6 text-muted-foreground">{event.summary}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {event.runId && onOpenRun ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onOpenRun(event.runId as string)}
          >
            {translate("common.open")}
          </Button>
        ) : null}
        {event.href && isSameOriginHref(event.href) ? (
          <Link
            href={event.href}
            className="rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {translate("common.open")}
          </Link>
        ) : null}
      </div>
    </article>
  );
}
