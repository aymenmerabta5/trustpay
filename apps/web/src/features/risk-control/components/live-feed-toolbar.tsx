"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import type { RiskControlTone } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskLiveFeedStatus } from "../use-live-feed";
import { ToneBadge } from "./badges";

const STATUS_TONE: Record<RiskLiveFeedStatus, RiskControlTone> = {
  connecting: "info",
  live: "success",
  polling: "warning",
  offline: "danger",
  paused: "muted",
};

export interface LiveFeedToolbarProps {
  translate: RiskControlTranslate;
  status: RiskLiveFeedStatus;
  bufferedCount: number;
  lastEventId: number | null;
  resyncCount: number;
  visibleCount: number;
  onPause: () => void;
  onResume: () => void;
  onResync: () => void;
  onJumpToLatest: () => void;
}

/** Connection badge, transport controls and the single polite summary region. */
export function LiveFeedToolbar({
  translate,
  status,
  bufferedCount,
  lastEventId,
  resyncCount,
  visibleCount,
  onPause,
  onResume,
  onResync,
  onJumpToLatest,
}: LiveFeedToolbarProps): React.JSX.Element {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone={STATUS_TONE[status]}>{translate(`feed.status.${status}`)}</ToneBadge>
        <Button
          type="button"
          size="sm"
          variant="outline"
          // Pausing is a reader action: with no working transport there is
          // nothing to pause (and Resume must stay available while paused).
          disabled={status === "offline"}
          onClick={status === "paused" ? onResume : onPause}
        >
          {status === "paused" ? translate("feed.resume") : translate("feed.pause")}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onResync}>
          {translate("feed.resync")}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onJumpToLatest}>
          {translate("feed.jumpToLatest")}
        </Button>
      </div>
      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
      >
        <span>
          {translate("events.title")}: {visibleCount}
        </span>
        {bufferedCount > 0 ? (
          <ToneBadge tone="warning">
            {translate("feed.buffered", { count: bufferedCount })}
          </ToneBadge>
        ) : null}
        {lastEventId !== null ? (
          <span dir="ltr" className="font-mono text-xs">
            {translate("events.seq")} #{lastEventId}
          </span>
        ) : null}
        {resyncCount > 0 ? (
          <span className="font-mono text-xs">
            {translate("feed.resync")} ×{resyncCount}
          </span>
        ) : null}
      </div>
    </>
  );
}
