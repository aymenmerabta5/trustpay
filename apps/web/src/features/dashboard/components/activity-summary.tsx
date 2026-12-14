"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { formatWalletAmount } from "@/features/wallet/model";
import type { WalletActivity } from "@/features/wallet/queries";

export function ActivitySummary({
  activity,
  currency,
}: {
  activity: WalletActivity;
  currency: string;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const locale = useLocale();

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        <span className="flex size-6 items-center justify-center rounded-md bg-success/10 text-success">
          <ArrowDownLeft className="size-3.5" aria-hidden />
        </span>
        {t("home.activity.totalIn")}
        <bdi className="font-medium text-foreground">
          {formatWalletAmount(activity.totalInflowMinor, currency, locale)}
        </bdi>
      </span>
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        <span className="flex size-6 items-center justify-center rounded-md bg-chart-3/15 text-chart-3">
          <ArrowUpRight className="size-3.5" aria-hidden />
        </span>
        {t("home.activity.totalOut")}
        <bdi className="font-medium text-foreground">
          {formatWalletAmount(activity.totalOutflowMinor, currency, locale)}
        </bdi>
      </span>
      <span className="text-xs text-muted-foreground">
        {t("home.activity.entries", { count: activity.entryCount })}
      </span>
    </div>
  );
}
