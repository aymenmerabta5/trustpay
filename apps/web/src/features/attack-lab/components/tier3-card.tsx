"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { formatLabDate } from "../model";
import {
  formatConfidence,
  formatShowcaseMoney,
  shortId,
  type TierShowcaseTier3,
} from "../tier-model";
import { CodeChips, DispositionBadge, LimitationNote, MetricTile, SectionLabel } from "./tier-bits";
import { Tier3Signals } from "./tier3-signals";
import { TierNotificationList } from "./tier-notification-list";
import { TierNotRun, TierShell } from "./tier-shell";

export function Tier3Card({ data }: { data: TierShowcaseTier3 | null }): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  const currency = data?.cases[0]?.currency ?? "DZD";
  return (
    <TierShell
      tier={3}
      mode="simulated"
      name={t("tiers.tier3.name")}
      role={t("tiers.tier3.role")}
      description={t("tiers.tier3.description")}
    >
      {!data ? (
        <TierNotRun />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {t("tiers.tier3.windowLabel")}:{" "}
            {t("tiers.tier3.windowValue", {
              start: formatLabDate(data.windowStart, locale),
              end: formatLabDate(data.windowEnd, locale),
            })}
          </p>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <MetricTile label={t("tiers.tier3.cases")} value={data.counts.cases} />
            <MetricTile
              label={t("tiers.tier3.confirmedFraud")}
              value={data.counts.confirmedFraud}
            />
            <MetricTile label={t("tiers.tier3.legitimate")} value={data.counts.legitimate} />
            <MetricTile label={t("tiers.tier3.escalated")} value={data.counts.escalated} />
          </dl>
          <p className="text-xs text-muted-foreground">
            {t("tiers.tier3.portfolioAmount")}:{" "}
            <span className="font-medium text-foreground tabular-nums">
              {formatShowcaseMoney(data.counts.amountMinor, currency, locale)}
            </span>
          </p>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.tier3.caseList")}</SectionLabel>
            <ul className="flex flex-col gap-2">
              {data.cases.map((item) => (
                <li key={item.caseId} className="rounded-md border border-border p-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{t(`tiers.caseKinds.${item.kind}` as never)}</Badge>
                    <DispositionBadge disposition={item.disposition} />
                    <Badge variant="outline">{formatConfidence(item.confidence, locale)}</Badge>
                    <span className="ms-auto text-xs font-medium tabular-nums">
                      {formatShowcaseMoney(item.amountMinor, item.currency, locale)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <code
                      dir="ltr"
                      className="font-mono text-[11px] text-muted-foreground"
                      title={item.caseId}
                    >
                      {shortId(item.caseId)}
                    </code>
                    <CodeChips codes={item.reasonCodes} max={4} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <Tier3Signals
            clusters={data.clusters}
            slaRisks={data.slaRisks}
            layerGaps={data.layerGaps}
            recommendedCases={data.recommendedCases}
          />
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.notificationsTitle")}</SectionLabel>
            <TierNotificationList notifications={data.notifications} />
          </div>
          <LimitationNote codes={data.limitationCodes} />
        </>
      )}
    </TierShell>
  );
}
