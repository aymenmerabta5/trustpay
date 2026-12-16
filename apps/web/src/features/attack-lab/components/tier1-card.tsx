"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { formatShowcaseMoney, shortId, verdictKey, type TierShowcaseTier1 } from "../tier-model";
import { LayerChips, MetricTile, SectionLabel } from "./tier-bits";
import { TierNotRun, TierShell } from "./tier-shell";

export function Tier1Card({ data }: { data: TierShowcaseTier1 | null }): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  return (
    <TierShell
      tier={1}
      mode="live"
      name={t("tiers.tier1.name")}
      role={t("tiers.tier1.role")}
      description={t("tiers.tier1.description")}
    >
      {!data ? (
        <TierNotRun />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={data.verdict === "stopped" ? "default" : "destructive"}>
              {t(`tiers.verdicts.${verdictKey(data.verdict)}` as never)}
            </Badge>
            {data.decision ? (
              <Badge variant={data.decision === "allowed" ? "outline" : "destructive"}>
                {t(`decisions.${data.decision}` as never)}
              </Badge>
            ) : null}
            <span className="text-xs text-muted-foreground">
              <code dir="ltr" className="font-mono">
                {shortId(data.runId)}
              </code>
            </span>
          </div>
          <dl className="grid grid-cols-3 gap-2">
            <MetricTile
              label={t("tiers.tier1.exposure")}
              value={formatShowcaseMoney(data.amountMinor, data.currency, locale)}
            />
            <MetricTile
              label={t("tiers.tier1.riskScore")}
              value={data.riskScore ?? t("tiers.none")}
            />
            <MetricTile label={t("tiers.tier1.steps")} value={data.stepCount} />
          </dl>
          <p className="text-xs text-muted-foreground">
            {t("stepsCounts", {
              allowed: data.counts.allowed,
              challenged: data.counts.challenged,
              held: data.counts.held,
              blocked: data.counts.blocked,
            })}
          </p>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.tier1.stoppedBy")}</SectionLabel>
            {data.stoppedBy ? (
              <code
                dir="ltr"
                className="w-fit rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-4"
              >
                {data.stoppedBy}
              </code>
            ) : (
              <span className="text-muted-foreground">{t("tiers.none")}</span>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("caughtByLayers")}</SectionLabel>
            <LayerChips layers={data.layersFired} />
          </div>
          <p className="mt-auto text-xs text-muted-foreground">
            {t(`scenarios.${data.scenario}.title` as never)}
          </p>
        </>
      )}
    </TierShell>
  );
}
