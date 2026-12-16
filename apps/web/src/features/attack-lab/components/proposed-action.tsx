"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { shortHash, type TierShowcaseProposedAction } from "../tier-model";

/** One agent-proposed action; never shown as executed without a human gate. */
export function ProposedAction({
  action,
}: {
  action: TierShowcaseProposedAction;
}): React.JSX.Element {
  const t = useTranslations("lab");
  return (
    <div className="rounded-md border border-border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{t(`tiers.actions.${action.actionType}` as never)}</Badge>
        <Badge variant="outline">
          {t("tiers.tier2.requiresApproval", {
            role: t(`tiers.roles.${action.approvalRole}` as never),
          })}
        </Badge>
        {action.requiresFourEyes ? (
          <Badge variant="outline">{t("tiers.tier4.fourEyes")}</Badge>
        ) : null}
      </div>
      <p className="mt-2 text-xs leading-5" dir="auto">
        {t(`tiers.rationales.${action.rationaleCode}` as never)}
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {t("tiers.tier2.riskAndReversibility", {
          risk: t(`tiers.riskLevels.${action.riskLevel}` as never),
          reversibility: t(`tiers.reversibilities.${action.reversibility}` as never),
        })}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        <span>{t("tiers.tier2.payloadHash")}</span>
        <code dir="ltr" className="font-mono" title={action.payloadHash}>
          {shortHash(action.payloadHash)}
        </code>
      </div>
    </div>
  );
}
