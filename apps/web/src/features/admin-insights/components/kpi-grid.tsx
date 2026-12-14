"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Banknote,
  Clock3,
  Coins,
  CreditCard,
  Scale,
  ShieldAlert,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatWalletAmount } from "../model";
import type { AdminOverview } from "../queries";

const TONES = {
  brand: "bg-brand-soft text-brand",
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-destructive/10 text-destructive",
} as const;

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  tone: keyof typeof TONES;
}): React.JSX.Element {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-surface">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-[0.1em] text-muted-foreground">
          {label}
        </p>
        <span
          className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", TONES[tone])}
        >
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p className="mt-4 truncate text-2xl font-semibold tracking-tight tabular-nums">
        <bdi>{value}</bdi>
      </p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p>
    </div>
  );
}

export function KpiGrid({ data }: { data: AdminOverview }): React.JSX.Element {
  const t = useTranslations("adminInsights");
  const locale = useLocale();
  const payments = data.series.reduce((sum, point) => sum + point.payments, 0);
  const fraud = data.risk.challenge + data.risk.hold + data.risk.block;
  const currency = data.currency;

  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi
        icon={Banknote}
        tone="brand"
        label={t("kpis.volume")}
        value={formatWalletAmount(data.metrics.totalVolumeMinor, currency, locale)}
        hint={t("kpis.volumeHint")}
      />
      <Kpi
        icon={Coins}
        tone="success"
        label={t("kpis.fees")}
        value={formatWalletAmount(data.metrics.feesCollectedMinor, currency, locale)}
        hint={t("kpis.feesHint")}
      />
      <Kpi
        icon={CreditCard}
        tone="primary"
        label={t("kpis.payments")}
        value={new Intl.NumberFormat(locale).format(payments)}
        hint={t("kpis.paymentsHint")}
      />
      <Kpi
        icon={ShieldAlert}
        tone="danger"
        label={t("kpis.fraud")}
        value={new Intl.NumberFormat(locale).format(fraud)}
        hint={t("kpis.fraudHint")}
      />
      <Kpi
        icon={Users}
        tone="primary"
        label={t("kpis.activeUsers")}
        value={new Intl.NumberFormat(locale).format(data.metrics.activeUsers)}
        hint={t("kpis.activeUsersHint")}
      />
      <Kpi
        icon={Wallet}
        tone="brand"
        label={t("kpis.wallets")}
        value={new Intl.NumberFormat(locale).format(data.metrics.walletsCount)}
        hint={t("kpis.walletsHint")}
      />
      <Kpi
        icon={Scale}
        tone="warning"
        label={t("kpis.openDisputes")}
        value={new Intl.NumberFormat(locale).format(data.metrics.openDisputes)}
        hint={t("kpis.openDisputesHint")}
      />
      <Kpi
        icon={Clock3}
        tone="danger"
        label={t("kpis.pendingReview")}
        value={new Intl.NumberFormat(locale).format(data.risk.pendingReview)}
        hint={t("kpis.pendingReviewHint")}
      />
    </dl>
  );
}
