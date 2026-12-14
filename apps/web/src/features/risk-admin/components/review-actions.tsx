"use client";

import { Button } from "@/components/ui/button";
import type { RiskTranslate } from "../translations";
import type { AnalystQueueItem } from "../types";

export interface ReviewActionsProps {
  translate: RiskTranslate;
  selected: AnalystQueueItem;
  busy: boolean;
  claim(): Promise<void> | void;
  release(): Promise<void> | void;
  escalate(): Promise<void> | void;
  reopen(): Promise<void> | void;
  override(): Promise<void> | void;
}

/** Lifecycle buttons for the selected queue item (claim/release/reopen/...). */
export function ReviewActions({
  translate,
  selected,
  busy,
  claim,
  release,
  escalate,
  reopen,
  override,
}: ReviewActionsProps): React.JSX.Element {
  const closed =
    selected.status === "decided" ||
    selected.status === "escalated" ||
    selected.status === "expired";
  return (
    <div className="flex flex-wrap gap-2">
      {selected.status === "pending" ? (
        <Button type="button" size="sm" disabled={busy} onClick={() => void claim()}>
          {translate("queue.claim")}
        </Button>
      ) : null}
      {selected.status === "in_review" ? (
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void release()}
          >
            {translate("queue.release")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void escalate()}
          >
            {translate("queue.escalate")}
          </Button>
        </>
      ) : null}
      {closed ? (
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void reopen()}
          >
            {translate("queue.reopen")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void override()}
          >
            {translate("queue.override")}
          </Button>
        </>
      ) : null}
    </div>
  );
}
