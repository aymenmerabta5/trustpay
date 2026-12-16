"use client";

import type * as React from "react";
import { formatAmountMinor } from "@repo/kernel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  dispositionLabelKey,
  finalLabelKey,
  formatMinorAmount,
  queueDecisionLabelKey,
  queueStatusLabelKey,
  queueStatusTone,
  recommendedActionLabelKey,
} from "../model";
import type { RiskControlTranslate } from "../translations";
import type { AnalystQueueItem } from "../types";
import { CaseEvidence } from "./case-evidence";
import { ToneBadge, formatTimestamp } from "./shared";

function amountLabel(item: AnalystQueueItem, locale: string): string {
  if (item.amountMinor === null || item.currency === null) return "—";
  return formatAmountMinor(item.amountMinor, item.currency, locale);
}

function identifier(value: string | null): React.JSX.Element {
  return (
    <code dir="ltr" className="break-all text-xs">
      {value ?? "—"}
    </code>
  );
}

/**
 * One flagged transaction as the model saw it: Tier 1 decision, calibrated
 * score, thresholds, cost-sensitive recommendation, expected loss, entity
 * evidence and the human-readable explanations. Read-only.
 */
export function CaseReport({
  selected,
  translate,
  locale,
}: {
  selected: AnalystQueueItem;
  translate: RiskControlTranslate;
  locale: string;
}): React.JSX.Element {
  const t = translate;
  const thresholds =
    selected.thresholdReview !== null && selected.thresholdBlock !== null
      ? `${selected.thresholdReview.toFixed(3)} / ${selected.thresholdBlock.toFixed(3)}`
      : null;
  const disposition = dispositionLabelKey(selected.disposition);
  return (
    <Card>
      <CardHeader className="gap-2">
        <CardTitle as="h2">{t("cases.reportTitle")}</CardTitle>
        <CardDescription className="font-mono text-xs" dir="ltr">
          {selected.txnId}
        </CardDescription>
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge tone={queueStatusTone(selected.status)}>
            {t(queueStatusLabelKey(selected.status))}
          </ToneBadge>
          <ToneBadge tone={selected.decision === "block" ? "danger" : "info"}>
            {t(queueDecisionLabelKey(selected.decision))}
          </ToneBadge>
          {disposition ? (
            <ToneBadge tone="muted">
              {t(disposition)}
              {selected.dispositionSource === "simulated" ? ` · ${t("cases.simulated")}` : ""}
            </ToneBadge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{t("cases.score")}</dt>
          <dd className="tabular-nums">
            {selected.score !== null ? selected.score.toFixed(4) : "—"}
          </dd>
          <dt className="text-muted-foreground">{t("cases.decision")}</dt>
          <dd>{t(queueDecisionLabelKey(selected.decision))}</dd>
          <dt className="text-muted-foreground">{t("cases.recommendedAction")}</dt>
          <dd>{t(recommendedActionLabelKey(selected.recommendedAction))}</dd>
          <dt className="text-muted-foreground">{t("cases.thresholds")}</dt>
          <dd className="tabular-nums">{thresholds ?? "—"}</dd>
          <dt className="text-muted-foreground">{t("cases.amount")}</dt>
          <dd className="tabular-nums">{amountLabel(selected, locale)}</dd>
          <dt className="text-muted-foreground">{t("cases.amountBand")}</dt>
          <dd>{selected.amountBand ?? "—"}</dd>
          <dt className="text-muted-foreground">{t("cases.expectedLoss")}</dt>
          <dd className="tabular-nums">
            {selected.expectedLossMinor !== null
              ? formatMinorAmount(selected.expectedLossMinor, locale)
              : "—"}
          </dd>
          <dt className="text-muted-foreground">{t("cases.model")}</dt>
          <dd>{selected.modelName ?? "—"}</dd>
          <dt className="text-muted-foreground">{t("cases.modelVersion")}</dt>
          <dd className="break-all">{selected.modelVersion ?? "—"}</dd>
          <dt className="text-muted-foreground">{t("cases.priority")}</dt>
          <dd className="tabular-nums">{selected.priority}</dd>
          <dt className="text-muted-foreground">{t("cases.status")}</dt>
          <dd>{t(queueStatusLabelKey(selected.status))}</dd>
          <dt className="text-muted-foreground">{t("cases.assignedTo")}</dt>
          <dd className="break-all">{selected.assignedAnalystId ?? t("cases.unassigned")}</dd>
          <dt className="text-muted-foreground">{t("cases.slaDue")}</dt>
          <dd className="tabular-nums">
            {selected.slaDueAt ? formatTimestamp(selected.slaDueAt, locale) : "—"}
          </dd>
          <dt className="text-muted-foreground">{t("cases.flaggedAt")}</dt>
          <dd className="tabular-nums">{formatTimestamp(selected.flaggedAt, locale)}</dd>
          <dt className="text-muted-foreground">{t("cases.flaggedBy")}</dt>
          <dd>{selected.flaggedBy}</dd>
          <dt className="text-muted-foreground">{t("cases.environment")}</dt>
          <dd>{selected.environment}</dd>
          <dt className="text-muted-foreground">{t("cases.payer")}</dt>
          <dd>{identifier(selected.payerUserId)}</dd>
          <dt className="text-muted-foreground">{t("cases.merchant")}</dt>
          <dd>{identifier(selected.merchantId)}</dd>
          <dt className="text-muted-foreground">{t("cases.device")}</dt>
          <dd>{identifier(selected.deviceId)}</dd>
          <dt className="text-muted-foreground">{t("cases.ipAddress")}</dt>
          <dd>{identifier(selected.ipAddress)}</dd>
          <dt className="text-muted-foreground">{t("cases.disposition")}</dt>
          <dd>{disposition ? t(disposition) : "—"}</dd>
          <dt className="text-muted-foreground">{t("cases.finalLabel")}</dt>
          <dd>{t(finalLabelKey(selected.finalLabel))}</dd>
          <dt className="text-muted-foreground">{t("cases.notes")}</dt>
          <dd className="break-words">{selected.notes ?? "—"}</dd>
        </dl>

        <CaseEvidence selected={selected} translate={t} />
      </CardContent>
    </Card>
  );
}
