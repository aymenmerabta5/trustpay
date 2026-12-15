"use client";

import * as React from "react";
import { actionRiskLabelKey, actionStatusLabelKey, reversibilityLabelKey } from "../model";
import type { RiskAgentAction, RiskActionStatus } from "../types";
import type { ApprovalsViewProps } from "../use-approvals";
import { PayloadDiff } from "./approval-diff";
import { ApprovalDecisionForm, type ApprovalDecision } from "./approval-decision-form";
import { EVIDENCE_LABELS } from "./labels";
import { JsonBlock, ToneBadge, formatTimestamp } from "./shared";

/** Status the server reports once a decision succeeded. */
const DECISION_STATUS: Record<ApprovalDecision, RiskActionStatus> = {
  approve: "approved",
  deny: "denied",
  revoke: "revoked",
};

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
  // Local receipt: set when a decision is submitted, shown only once the
  // refreshed action carries the matching status. The card stays mounted while
  // the item remains selected, so a failed decision shows no success line.
  const [decision, setDecision] = React.useState<ApprovalDecision | null>(null);
  const showSuccess = decision !== null && action.status === DECISION_STATUS[decision];

  // The reason field lives in the shared approvals form; clear it when this
  // details view unmounts because another action (or tab) was selected.
  const form = approvals.form;
  React.useEffect(() => {
    return () => form.reset();
  }, [form]);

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
            <dd className="min-w-0 break-all font-mono text-xs">
              <span dir="ltr">{action.approvedBy}</span>
            </dd>
          </>
        ) : null}
        {action.deniedBy ? (
          <>
            <dt className="text-muted-foreground">{translate("approvals.deniedBy")}</dt>
            <dd className="min-w-0 break-all font-mono text-xs">
              <span dir="ltr">{action.deniedBy}</span>
            </dd>
          </>
        ) : null}
        {action.revokedBy ? (
          <>
            <dt className="text-muted-foreground">{translate("approvals.revokedBy")}</dt>
            <dd className="min-w-0 break-all font-mono text-xs">
              <span dir="ltr">{action.revokedBy}</span>
            </dd>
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
        label={EVIDENCE_LABELS.payload}
        value={action.payload}
        emptyLabel={translate("common.none")}
      />
      <PayloadDiff payload={action.payload} label={EVIDENCE_LABELS.diff} />

      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <p>{translate("approvals.fourEyesHint")}</p>
        {action.reversibility === "irreversible" ? (
          <p className="text-destructive">{translate("approvals.irreversibleHint")}</p>
        ) : null}
        {!approvals.canApproveSelected ? <p>{translate("approvals.noRoleHint")}</p> : null}
        {!approvals.canApproveSelected ? <p>{translate("approvals.cannotApprove")}</p> : null}
        {!approvals.canRevokeSelected ? <p>{translate("approvals.cannotRevoke")}</p> : null}
      </div>

      <ApprovalDecisionForm approvals={approvals} canDeny={canDeny} onDecision={setDecision} />

      {showSuccess ? (
        <p role="status" className="text-sm font-medium text-success">
          <span aria-hidden>✓ </span>
          {translate(actionStatusLabelKey(action.status))}
        </p>
      ) : null}
    </div>
  );
}
