"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import {
  actionRiskLabelKey,
  actionStatusLabelKey,
  actionStatusTone,
  actionTypeLabelKey,
  reversibilityLabelKey,
} from "../model";
import type { RiskControlTranslate } from "../translations";
import type { RiskAgentAction } from "../types";
import { EVIDENCE_LABELS } from "./labels";
import { JsonBlock, ToneBadge, formatTimestamp } from "./shared";

/** One proposed action with its decision facts and execution receipt. */
export function RunDetailActionCard({
  action,
  translate,
  locale,
  onOpenApprovals,
}: {
  action: RiskAgentAction;
  translate: RiskControlTranslate;
  locale: string;
  onOpenApprovals: (actionId: string) => void;
}): React.JSX.Element {
  const t = translate;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{t(actionTypeLabelKey(action.actionType))}</span>
        <ToneBadge tone={actionStatusTone(action.status)}>
          {t(actionStatusLabelKey(action.status))}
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
          {t(actionRiskLabelKey(action.riskLevel))}
        </ToneBadge>
        <ToneBadge tone={action.reversibility === "irreversible" ? "danger" : "info"}>
          {t(reversibilityLabelKey(action.reversibility))}
        </ToneBadge>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">{t("approvals.target")}</dt>
        <dd className="min-w-0 break-all font-mono" dir="ltr">
          {action.targetType}/{action.targetId}
        </dd>
        <dt className="text-muted-foreground">{t("approvals.payloadHash")}</dt>
        <dd className="min-w-0 break-all font-mono" dir="ltr">
          {action.payloadHash}
        </dd>
        <dt className="text-muted-foreground">{t("approvals.expiresAt")}</dt>
        <dd>
          <time dateTime={action.expiresAt} className="tabular-nums">
            {formatTimestamp(action.expiresAt, locale)}
          </time>
        </dd>
        {action.approvedBy ? (
          <>
            <dt className="text-muted-foreground">{t("approvals.approvedBy")}</dt>
            <dd className="min-w-0 break-all font-mono">
              <span dir="ltr">{action.approvedBy}</span>
            </dd>
          </>
        ) : null}
        {action.deniedBy ? (
          <>
            <dt className="text-muted-foreground">{t("approvals.deniedBy")}</dt>
            <dd className="min-w-0 break-all font-mono">
              <span dir="ltr">{action.deniedBy}</span>
            </dd>
          </>
        ) : null}
        {action.revokedBy ? (
          <>
            <dt className="text-muted-foreground">{t("approvals.revokedBy")}</dt>
            <dd className="min-w-0 break-all font-mono">
              <span dir="ltr">{action.revokedBy}</span>
            </dd>
          </>
        ) : null}
        {action.executedAt ? (
          <>
            <dt className="text-muted-foreground">{t("approvals.executedAt")}</dt>
            <dd>
              <time dateTime={action.executedAt} className="tabular-nums">
                {formatTimestamp(action.executedAt, locale)}
              </time>
            </dd>
          </>
        ) : null}
        {action.compensationActionId ? (
          <>
            <dt className="text-muted-foreground">{t("approvals.revoke")}</dt>
            <dd className="min-w-0 break-all font-mono">
              <span dir="ltr">{action.compensationActionId}</span>
            </dd>
          </>
        ) : null}
      </dl>
      <JsonBlock
        label={EVIDENCE_LABELS.payload}
        value={action.payload}
        emptyLabel={t("common.none")}
      />
      {action.result ? <JsonBlock label={EVIDENCE_LABELS.result} value={action.result} /> : null}
      {action.error ? <p className="text-xs text-destructive">{action.error}</p> : null}
      {action.status === "proposed" || action.status === "approved" ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onOpenApprovals(action.id)}
        >
          {t("nextActions.kind.approval")}
        </Button>
      ) : null}
    </li>
  );
}
