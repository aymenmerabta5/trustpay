"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatLimitMinor } from "../model";
import type { SafetySettings } from "../use-safety-settings";

/** Today's remaining limit and KYC context. */
export function SafetyLimitSection({ state }: { state: SafetySettings }): React.JSX.Element {
  const t = useTranslations("settingsSafety");
  const locale = useLocale();
  const limit = state.overview.data?.dailyLimit;

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t("dailyLimit.title")}</h3>
      {limit ? (
        <>
          <p className="text-sm">
            {limit.exhausted
              ? t("dailyLimit.exhausted")
              : t("dailyLimit.remaining", {
                  remaining: formatLimitMinor(limit.remainingMinor, limit.currency, locale),
                  limit: formatLimitMinor(limit.limitMinor, limit.currency, locale),
                })}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("dailyLimit.spent", {
              spent: formatLimitMinor(limit.spentMinor, limit.currency, locale),
            })}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("dailyLimit.kycHint", { level: state.overview.data?.kycLevel ?? "none" })}
          </p>
        </>
      ) : null}
    </section>
  );
}
