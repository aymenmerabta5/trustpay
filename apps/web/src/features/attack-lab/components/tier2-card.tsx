"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import {
  formatConfidence,
  isKnownScenario,
  layerLabelKey,
  shortId,
  verdictKey,
  type TierShowcaseEvidenceRef,
  type TierShowcaseTier2,
} from "../tier-model";
import { ProposedAction } from "./proposed-action";
import { CodeChips, DispositionBadge, LimitationNote, SectionLabel } from "./tier-bits";
import { TierNotRun, TierShell } from "./tier-shell";

function EvidenceReference({ item }: { item: TierShowcaseEvidenceRef }): React.JSX.Element {
  const t = useTranslations("lab");
  if (item.kind === "assessment" && isKnownScenario(item.reference)) {
    return <span dir="auto">{t(`scenarios.${item.reference}.title` as never)}</span>;
  }
  if (item.kind === "audit") {
    return <span>{t(`tiers.verdicts.${verdictKey(item.reference)}` as never)}</span>;
  }
  return (
    <code dir="ltr" className="font-mono text-[11px]">
      {item.reference}
    </code>
  );
}

export function Tier2Card({ data }: { data: TierShowcaseTier2 | null }): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  return (
    <TierShell
      tier={2}
      mode="simulated"
      name={t("tiers.tier2.name")}
      role={t("tiers.tier2.role")}
      description={t("tiers.tier2.description")}
    >
      {!data ? (
        <TierNotRun />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <DispositionBadge disposition={data.recommendedDisposition} />
            <Badge variant="outline">
              {t("tiers.tier2.confidence", {
                value: formatConfidence(data.confidence, locale),
              })}
            </Badge>
          </div>
          <p className="text-xs leading-5 text-muted-foreground" dir="auto">
            {t(`tiers.dispositionDescriptions.${data.recommendedDisposition}` as never)}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("tiers.tier2.caseLabel")}{" "}
            <code dir="ltr" className="font-mono" title={data.caseId}>
              {shortId(data.caseId)}
            </code>{" "}
            · {t("tiers.tier2.sourceRun")}{" "}
            <code dir="ltr" className="font-mono" title={data.sourceRunId}>
              {shortId(data.sourceRunId)}
            </code>
          </p>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.tier2.reasons")}</SectionLabel>
            <CodeChips codes={data.reasonCodes} max={8} />
          </div>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.tier2.layerFindings")}</SectionLabel>
            {data.layerFindings.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("tiers.none")}</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {data.layerFindings.map((finding) => {
                  const key = layerLabelKey(finding.layerId);
                  return (
                    <li
                      key={`${finding.layerId}-${finding.evidenceId}`}
                      className="flex flex-wrap items-center gap-2 text-xs"
                    >
                      <span className="font-medium">{key ? t(key as never) : finding.layerId}</span>
                      <Badge
                        variant={
                          finding.verdict === "catch"
                            ? "default"
                            : finding.verdict === "warning"
                              ? "secondary"
                              : "outline"
                        }
                      >
                        {t(`tiers.layerVerdicts.${finding.verdict}` as never)}
                      </Badge>
                      <code dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                        {finding.evidenceId}
                      </code>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.tier2.evidence")}</SectionLabel>
            <ul className="flex flex-col gap-1.5">
              {data.evidence.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="outline">{t(`tiers.evidenceKinds.${item.kind}` as never)}</Badge>
                  <EvidenceReference item={item} />
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.tier2.proposedAction")}</SectionLabel>
            {data.proposedActions.map((action) => (
              <ProposedAction key={action.actionType} action={action} />
            ))}
          </div>
          <LimitationNote codes={data.limitationCodes} />
        </>
      )}
    </TierShell>
  );
}
