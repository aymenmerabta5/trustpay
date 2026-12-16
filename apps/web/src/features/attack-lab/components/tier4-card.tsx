"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { formatLabDate } from "../model";
import { shortHash, shortId, type TierShowcaseTier4 } from "../tier-model";
import { DispositionBadge, SectionLabel } from "./tier-bits";
import { TierNotificationList } from "./tier-notification-list";
import { TierNotRun, TierShell } from "./tier-shell";

const CONTROL_SWITCHES = [
  { key: "agentsEnabled", i18n: "agents" },
  { key: "tier2Enabled", i18n: "tier2" },
  { key: "tier3Enabled", i18n: "tier3" },
  { key: "actionsEnabled", i18n: "actions" },
  { key: "autoDispatchEnabled", i18n: "autoDispatch" },
] as const;

export function Tier4Card({ data }: { data: TierShowcaseTier4 | null }): React.JSX.Element {
  const t = useTranslations("lab");
  const locale = useLocale();
  return (
    <TierShell
      tier={4}
      mode="simulated"
      name={t("tiers.tier4.name")}
      role={t("tiers.tier4.role")}
      description={t("tiers.tier4.description")}
      className="lg:col-span-2"
    >
      {!data ? (
        <TierNotRun />
      ) : (
        <>
          <div className="rounded-md border border-border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionLabel>
                {t("tiers.tier4.controlsTitle", { version: data.controls.version })}
              </SectionLabel>
              {data.controls.updatedAt ? (
                <span className="text-[11px] text-muted-foreground">
                  {formatLabDate(data.controls.updatedAt, locale)}
                </span>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CONTROL_SWITCHES.map(({ key, i18n }) => {
                const enabled = data.controls[key];
                return (
                  <Badge key={key} variant={enabled ? "default" : "outline"}>
                    {t(`tiers.tier4.controls.${i18n}` as never)}:{" "}
                    {t(enabled ? "tiers.tier4.on" : "tiers.tier4.off")}
                  </Badge>
                );
              })}
            </div>
            {data.controls.reason ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {t("tiers.tier4.controlsReason", { reason: data.controls.reason })}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.tier4.decisionsTitle")}</SectionLabel>
            <ul className="grid gap-3 md:grid-cols-2">
              {data.decisions.map((decision) => (
                <li key={decision.actionId} className="rounded-md border border-border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <DispositionBadge disposition={decision.finalDisposition} />
                    <Badge variant="secondary">
                      {t(`tiers.actions.${decision.actionType}` as never)}
                    </Badge>
                    <Badge variant="outline">
                      {t(`tiers.tier4.${decision.decision}` as never)}
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs leading-5" dir="auto">
                    {t(`tiers.humanReasons.${decision.reasonCode}` as never)}
                  </p>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {t("tiers.tier4.decidedBy", {
                      name: decision.decidedByName ?? decision.decidedByUserId,
                    })}{" "}
                    ·{" "}
                    {decision.requiresFourEyes
                      ? t("tiers.tier4.fourEyes")
                      : t("tiers.tier4.singleApprover")}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <code dir="ltr" className="font-mono" title={decision.caseId}>
                      {shortId(decision.caseId)}
                    </code>
                    <span>{t("tiers.tier2.payloadHash")}</span>
                    <code dir="ltr" className="font-mono" title={decision.payloadHash}>
                      {shortHash(decision.payloadHash)}
                    </code>
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {decision.executed ? t("tiers.tier4.executed") : t("tiers.tier4.notExecuted")}
                  </p>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{t("tiers.notificationsTitle")}</SectionLabel>
            <TierNotificationList notifications={data.notifications} />
          </div>
        </>
      )}
    </TierShell>
  );
}
