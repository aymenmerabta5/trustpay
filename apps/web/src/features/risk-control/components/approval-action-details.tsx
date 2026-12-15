"use client";

import type * as React from "react";
import { actionRiskLabelKey, reversibilityLabelKey } from "../model";
import type { RiskAgentAction } from "../types";
import type { ApprovalsViewProps } from "../use-approvals";
import { PayloadDiff } from "./approval-diff";
import { ApprovalDecisionForm } from "./approval-decision-form";
import { JsonBlock, ToneBadge, formatTimestamp } from "./shared";

/** Expanded card: facts, exact payload, honest diff, policy hints, decision form. */
export function ApprovalActionDetails({
  action,
  approvals,
  locale,
}: {
  action: RiskAgentAction;
  approvals: ApprovalsViewProps;
  locale: string;
}): React.JSX.Element {
  const { translate } = approvals;
  const canDeny = action.status === "proposed" || action.status === "approved";
  return (
    <div id={`action-${action.id}`} className="flex flex-col gap-5 border-t border-border p-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">{translate("approvals.target")}</dt>
        <dd className="min-w-0 break-all font-mono text-xs" dir="ltr">
          {action.targetType}/{action.targetId}
        </dd>
        <dt className="text-muted-foreground">{translate("approvals.riskLevel")}</dt>
        <dd>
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
        </dd>
        <dt className="text-muted-foreground">{translate("approvals.reversibility")}</dt>
        <dd>
          <ToneBadge tone={action.reversibility === "irreversible" ? "danger" : "info"}>
            {translate(reversibilityLabelKey(action.reversibility))}
          </ToneBadge>
        </dd>
        <dt className="text-muted-foreground">{translate("approvals.expiresAt")}</dt>
        <dd>
          <time dateTime={action.expiresAt} className="tabular-nums">
            {formatTimestamp(action.expiresAt, locale)}
          </time>
        </dd>
        <dt className="text-muted-foreground">{translate("approvals.payloadHash")}</dt>
        <dd className="min-w-0 break-all font-mono text-xs" dir="ltr">
          {action.payloadHash}
        </dd>
        {action.approvedBy ? (
          <>
            <dt className="text-muted-foreground">{translate("approvals.approvedBy")}</dt>
            <dd className="font-mono text-xs">{action.approvedBy}</dd>
          </>
        ) : null}
        {action.deniedBy ? (
          <>
            <dt className="text-muted-foreground">{translate("approvals.deniedBy")}</dt>
            <dd className="font-mono text-xs">{action.deniedBy}</dd>
          </>
        ) : null}
        {action.revokedBy ? (
          <>
            <dt className="text-muted-foreground">{translate("approvals.revokedBy")}</dt>
            <dd className="font-mono text-xs">{action.revokedBy}</dd>
          </>
        ) : null}
        {action.executedAt ? (
          <>
            <dt className="text-muted-foreground">{translate("approvals.executedAt")}</dt>
            <dd>
              <time dateTime={action.executedAt} className="tabular-nums">
                {formatTimestamp(action.executedAt, locale)}
              </time>
            </dd>
          </>
        ) : null}
      </dl>

      <JsonBlock
        label={translate("approvals.target")}
        value={action.payload}
        emptyLabel={translate("common.none")}
      />
      <PayloadDiff payload={action.payload} label={translate("approvals.payloadHash")} />

      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <p>{translate("approvals.fourEyesHint")}</p>
        {action.reversibility === "irreversible" ? (
          <p className="text-destructive">{translate("approvals.irreversibleHint")}</p>
        ) : null}
        {!approvals.canApproveSelected ? <p>{translate("approvals.noRoleHint")}</p> : null}
        {!approvals.canApproveSelected ? <p>{translate("approvals.cannotApprove")}</p> : null}
        {!approvals.canRevokeSelected ? <p>{translate("approvals.cannotRevoke")}</p> : null}
      </div>

      <ApprovalDecisionForm approvals={approvals} canDeny={canDeny} />
    </div>
  );
}
