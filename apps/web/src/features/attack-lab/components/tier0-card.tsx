"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { shortId, verdictKey, type TierShowcaseTier0 } from "../tier-model";
import { CodeChips, LayerChips, MetricTile, SectionLabel } from "./tier-bits";
import { TierNotRun, TierShell } from "./tier-shell";

export function Tier0Card({ data }: { data: TierShowcaseTier0 | null }): React.JSX.Element {
  const t = useTranslations("lab");
  return (
    <TierShell
      tier={0}
      mode="live"
      name={t("tiers.tier0.name")}
      role={t("tiers.tier0.role")}
      description={t("tiers.tier0.description")}
    >
      {!data ? (
        <TierNotRun />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={data.verdict === "stopped" ? "default" : "destructive"}>
              {t(`tiers.verdicts.${verdictKey(data.verdict)}` as never)}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {t("tiers.tier0.drillLabel")} ·{" "}
              <code dir="ltr" className="font-mono">
                {shortId(data.runId)}
              </code>
            </span>
          </div>
          <dl className="grid grid-cols-3 gap-2">
            <MetricTile label={t("tiers.tier0.blocked")} value={data.blockedCount} />
            <MetricTile label={t("tiers.tier0.allowed")} value={data.allowedCount} />
            <MetricTile label={t("tiers.tier0.total")} value={data.totalCount} />
          </dl>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("caughtByLayers")}</SectionLabel>
            <LayerChips layers={data.layersFired} />
          </div>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.tier0.codes")}</SectionLabel>
            <CodeChips codes={data.codes} max={10} />
          </div>
        </>
      )}
    </TierShell>
  );
}
