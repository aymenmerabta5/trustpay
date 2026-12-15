"use client";

import type * as React from "react";
import {
  actionRiskLabelKey,
  actionStatusLabelKey,
  actionStatusTone,
  actionTypeLabelKey,
} from "../model";
import type { RiskAgentAction } from "../types";
import type { ApprovalsViewProps } from "../use-approvals";
import { ApprovalActionDetails } from "./approval-action-details";
import { ToneBadge, formatTimestamp } from "./shared";

/** Disclosure card for one action; details mount only while selected. */
export function ApprovalCard({
  action,
  approvals,
  locale,
}: {
  action: RiskAgentAction;
  approvals: ApprovalsViewProps;
  locale: string;
}): React.JSX.Element {
  const { translate } = approvals;
  const isSelected = approvals.selected?.id === action.id;
  return (
    <li className="rounded-lg border border-border bg-card">
      <button
        type="button"
        aria-expanded={isSelected}
        aria-controls={isSelected ? `action-${action.id}` : undefined}
        onClick={() => approvals.select(isSelected ? null : action.id)}
        className="flex w-full flex-col gap-2 rounded-lg p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">
            {translate(actionTypeLabelKey(action.actionType))}
          </span>
          <ToneBadge tone={actionStatusTone(action.status)}>
            {translate(actionStatusLabelKey(action.status))}
          </ToneBadge>
          <ToneBadge
            tone={
              action.riskLevel === "low"
                ? "info"
                : action.riskLevel === "medium"
                  ? "warning"
                  : "danger"
            }
          >
            {translate(actionRiskLabelKey(action.riskLevel))}
          </ToneBadge>
        </span>
        <span className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="font-mono" dir="ltr">
            {action.targetType}/{action.targetId}
          </span>
          <span>
            {translate("approvals.expiresAt")}{" "}
            <time dateTime={action.expiresAt} className="tabular-nums">
              {formatTimestamp(action.expiresAt, locale)}
            </time>
          </span>
        </span>
      </button>
      {isSelected ? (
        <ApprovalActionDetails action={action} approvals={approvals} locale={locale} />
      ) : null}
    </li>
  );
}
