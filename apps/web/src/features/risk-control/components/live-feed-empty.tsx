"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import type { RiskLiveFeedStatus } from "../model";
import type { RiskControlTranslate } from "../translations";
import { feedEmptyText } from "./feed-status-text";
import { EmptyPanel } from "./shared";

/**
 * Empty/filtered state of the Live tab. Kept separate from the feed shell so
 * the shell stays focused on scanning and the empty copy has one owner.
 */
export interface LiveFeedEmptyProps {
  translate: RiskControlTranslate;
  status: RiskLiveFeedStatus;
  bufferedCount: number;
  eventCount: number;
  filteredOut: boolean;
  severityLabel: string;
  subjectLabel: string;
  onClearFilters(): void;
  onResume(): void;
  onResync(): void;
}

export function LiveFeedEmpty({
  translate,
  status,
  bufferedCount,
  eventCount,
  filteredOut,
  severityLabel,
  subjectLabel,
  onClearFilters,
  onResume,
  onResync,
}: LiveFeedEmptyProps): React.JSX.Element {
  if (filteredOut) {
    return (
      <EmptyPanel
        title={translate("common.none")}
        description={`${translate("events.severity")}: ${severityLabel} · ${translate(
          "events.subject",
        )}: ${subjectLabel}`}
      >
        <Button type="button" size="sm" variant="outline" onClick={onClearFilters}>
          {translate("common.all")}
        </Button>
      </EmptyPanel>
    );
  }

  return (
    <EmptyPanel
      title={feedEmptyText(status, bufferedCount, translate)}
      description={
        status === "live" || status === "polling" ? translate("feed.description") : undefined
      }
    >
      {eventCount === 0 && status !== "offline" ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={status === "paused" ? onResume : onResync}
        >
          {status === "paused" ? translate("feed.resume") : translate("feed.resync")}
        </Button>
      ) : null}
    </EmptyPanel>
  );
}
