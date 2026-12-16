"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import {
  layerLabelKey,
  shortHash,
  shortId,
  type TierShowcaseLayerGap,
  type TierShowcasePortfolioCluster,
  type TierShowcaseRecommendedCase,
  type TierShowcaseSlaRisk,
} from "../tier-model";
import { SectionLabel } from "./tier-bits";

export interface Tier3SignalsProps {
  clusters: readonly TierShowcasePortfolioCluster[];
  slaRisks: readonly TierShowcaseSlaRisk[];
  layerGaps: readonly TierShowcaseLayerGap[];
  recommendedCases: readonly TierShowcaseRecommendedCase[];
}

/** Portfolio-level signals surfaced by the Tier 3 sweep. */
export function Tier3Signals(props: Tier3SignalsProps): React.JSX.Element {
  const t = useTranslations("lab");
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <SectionLabel>{t("tiers.tier3.clusters")}</SectionLabel>
        {props.clusters.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("tiers.tier3.noClusters")}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {props.clusters.map((cluster) => (
              <li
                key={`${cluster.entityType}-${cluster.entityHash}`}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <Badge variant={cluster.risk === "high" ? "destructive" : "secondary"}>
                  {t(`tiers.riskLevels.${cluster.risk}` as never)}
                </Badge>
                <span>{t(`tiers.entityTypes.${cluster.entityType}` as never)}</span>
                <code
                  dir="ltr"
                  className="font-mono text-[11px] text-muted-foreground"
                  title={cluster.entityHash}
                >
                  {shortHash(cluster.entityHash)}
                </code>
                <span className="text-muted-foreground">×{cluster.caseIds.length}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <SectionLabel>{t("tiers.tier3.slaRisks")}</SectionLabel>
        {props.slaRisks.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("tiers.tier3.noSlaRisks")}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {props.slaRisks.map((risk) => (
              <li
                key={`${risk.caseId}-${risk.bucket}`}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <code dir="ltr" className="font-mono" title={risk.caseId}>
                  {shortId(risk.caseId)}
                </code>
                <Badge variant={risk.bucket === "near" ? "secondary" : "destructive"}>
                  {t(`tiers.slaBuckets.${risk.bucket}` as never)}
                </Badge>
                <span className="text-muted-foreground">
                  {risk.owner || t("tiers.tier3.unassigned")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <SectionLabel>{t("tiers.tier3.layerGaps")}</SectionLabel>
        {props.layerGaps.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("tiers.tier3.noLayerGaps")}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {props.layerGaps.map((gap) => {
              const key = layerLabelKey(gap.layerId);
              return (
                <li key={gap.layerId} className="text-xs leading-5">
                  <span className="font-medium">{key ? t(key as never) : gap.layerId}</span>{" "}
                  <span className="text-muted-foreground">
                    ×{gap.count} — {t(`tiers.gapNotes.${gap.noteCode}` as never)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <SectionLabel>{t("tiers.tier3.recommended")}</SectionLabel>
        {props.recommendedCases.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("tiers.none")}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {props.recommendedCases.map((item) => (
              <li key={item.caseId} className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="secondary">
                  {t(`tiers.recommendedActions.${item.proposedAction}` as never)}
                </Badge>
                <code dir="ltr" className="font-mono" title={item.caseId}>
                  {shortId(item.caseId)}
                </code>
                <span className="text-muted-foreground">
                  {t(`tiers.recommendedReasons.${item.reasonCode}` as never)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
