"use client";

import type * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { dispositionLabelKey, type CaseCapabilities } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { CaseCommandsViewProps } from "../use-cases";
import { LoadingPanel, ToneBadge, formatTimestamp } from "./shared";

/**
 * Append-only decision log for the selected case. The procedure is
 * admin-only today, so other roles get an explicit explanation instead of an
 * empty list that pretends there is no history.
 */
export function CaseDecisionLog({
  commands,
  capabilities,
  translate,
  locale,
}: {
  commands: CaseCommandsViewProps;
  capabilities: CaseCapabilities;
  translate: RiskControlTranslate;
  locale: string;
}): React.JSX.Element {
  const t = translate;
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("cases.decisionLogTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!capabilities.canReadDecisionLog ? (
          <p className="text-sm text-muted-foreground">{t("cases.decisionLogAdminOnly")}</p>
        ) : commands.decisionsLoading ? (
          <LoadingPanel label={t("cases.decisionsLoading")} />
        ) : commands.decisions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("cases.decisionLogEmpty")}</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {commands.decisions.map((decision) => {
              const disposition = dispositionLabelKey(decision.dispositionAfter);
              return (
                <li
                  key={decision.id}
                  className="flex flex-col gap-1 border-s-2 border-border ps-3 text-sm"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium" dir="ltr">
                      {decision.action}
                    </span>
                    {disposition ? <ToneBadge tone="muted">{t(disposition)}</ToneBadge> : null}
                    <time
                      dateTime={decision.occurredAt}
                      className="text-xs tabular-nums text-muted-foreground"
                    >
                      {formatTimestamp(decision.occurredAt, locale)}
                    </time>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("cases.decisionLogActor")}: {decision.actorType}/{decision.actorId}
                  </span>
                  {decision.notes ? (
                    <p className="text-muted-foreground">{decision.notes}</p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
