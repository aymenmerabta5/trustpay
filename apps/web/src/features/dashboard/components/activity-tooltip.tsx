"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import type { TooltipContentProps } from "recharts";
import { formatWalletAmount } from "@/features/wallet/model";
import type { WalletActivityBucket } from "@/features/wallet/queries";
import { formatShortDay } from "../model";

export function ActivityTooltip({
  active,
  payload,
  label,
  currency,
}: TooltipContentProps & { currency: string }): React.JSX.Element | null {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload as WalletActivityBucket | undefined;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-popover">
      <p className="mb-1 font-medium">{formatShortDay(String(label), locale)}</p>
      <p className="text-muted-foreground">
        {t("home.activity.inflow")}{" "}
        <bdi className="font-medium text-foreground">
          {formatWalletAmount(point.inflowMinor, currency, locale)}
        </bdi>
      </p>
      <p className="text-muted-foreground">
        {t("home.activity.outflow")}{" "}
        <bdi className="font-medium text-foreground">
          {formatWalletAmount(point.outflowMinor, currency, locale)}
        </bdi>
      </p>
      <p className="text-xs text-muted-foreground">
        {t("home.activity.entries", { count: point.entries })}
      </p>
    </div>
  );
}
