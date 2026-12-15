"use client";

import * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { eventSubject, type RiskEventSubjectType } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskControlEventSeverity } from "../types";
import type { LiveFeedViewProps } from "../use-live-feed";
import { EventRow } from "./event-row";
import { FeedFilters } from "./feed-filters";
import { LiveFeedEmpty } from "./live-feed-empty";
import { LiveFeedToolbar } from "./live-feed-toolbar";
import { ErrorPanel } from "./shared";

/**
 * Live tab: connection badge, pause/resume, filters, a flat scanning feed and a
 * deliberate jump-to-latest control. Nothing here auto-scrolls: new events
 * append while the reader keeps their position (plan §4.5).
 */
export interface LiveFeedProps extends LiveFeedViewProps {
  translate: RiskControlTranslate;
  locale: string;
  onOpenRun: (runId: string) => void;
}

export function LiveFeed({
  translate,
  locale,
  onOpenRun,
  status,
  events,
  bufferedCount,
  lastEventId,
  resyncCount,
  pause,
  resume,
  resync,
}: LiveFeedProps): React.JSX.Element {
  const [severity, setSeverity] = React.useState<RiskControlEventSeverity | "all">("all");
  const [subject, setSubject] = React.useState<RiskEventSubjectType | "all">("all");
  const listRef = React.useRef<HTMLUListElement | null>(null);

  const visible = events.filter(
    (event) =>
      (severity === "all" || event.severity === severity) &&
      (subject === "all" || eventSubject(event).type === subject),
  );
  const filtersActive = severity !== "all" || subject !== "all";
  const filteredOut = filtersActive && events.length > 0 && visible.length === 0;

  function jumpToLatest(): void {
    // A jump, not an animation: reduced-motion users get the same position.
    // The scroll container is the list itself, not a sentinel after it.
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }

  function clearFilters(): void {
    setSeverity("all");
    setSubject("all");
  }

  const severityLabel =
    severity === "all" ? translate("common.all") : translate(`severity.${severity}`);
  const subjectLabel = subject === "all" ? translate("common.all") : translate(`events.${subject}`);

  return (
    <Card>
      <CardHeader className="gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle as="h2">{translate("feed.title")}</CardTitle>
          <CardDescription>{translate("feed.description")}</CardDescription>
        </div>
        <LiveFeedToolbar
          translate={translate}
          status={status}
          bufferedCount={bufferedCount}
          lastEventId={lastEventId}
          resyncCount={resyncCount}
          visibleCount={visible.length}
          onPause={pause}
          onResume={resume}
          onResync={resync}
          onJumpToLatest={jumpToLatest}
        />
        <FeedFilters
          translate={translate}
          severity={severity}
          subject={subject}
          onSeverityChange={setSeverity}
          onSubjectChange={setSubject}
        />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {status === "offline" ? (
          <ErrorPanel
            title={translate("feed.errorTitle")}
            message={translate("errors.streamTitle")}
            retryLabel={translate("common.retry")}
            onRetry={resync}
          />
        ) : null}
        {visible.length === 0 ? (
          <LiveFeedEmpty
            translate={translate}
            status={status}
            bufferedCount={bufferedCount}
            eventCount={events.length}
            filteredOut={filteredOut}
            severityLabel={severityLabel}
            subjectLabel={subjectLabel}
            onClearFilters={clearFilters}
            onResume={resume}
            onResync={resync}
          />
        ) : (
          <ul
            ref={listRef}
            aria-label={translate("feed.title")}
            className="flex max-h-[36rem] flex-col gap-2 overflow-y-auto"
          >
            {visible.map((event) => (
              <li key={event.id} className="min-w-0">
                <EventRow
                  event={event}
                  translate={translate}
                  locale={locale}
                  onOpenRun={onOpenRun}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
