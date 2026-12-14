import type * as React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowUpRight, Check, Link2, RotateCcw, Scale, ShieldAlert, Store } from "lucide-react";
import { formatMarketingAmount } from "./format";
import { VisualFrame } from "./visual-frame";

export async function WalletLedgerVisual(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing.features");
  const locale = await getLocale();
  return (
    <VisualFrame>
      <dl className="space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">{t("debits")}</dt>
          <dd dir="ltr" className="font-medium tabular-nums">
            {formatMarketingAmount(512.35, "USD", locale)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">{t("credits")}</dt>
          <dd dir="ltr" className="font-medium tabular-nums">
            {formatMarketingAmount(512.35, "USD", locale)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-2.5">
          <dt className="text-muted-foreground">{t("difference")}</dt>
          <dd className="flex items-center gap-1.5 font-medium">
            <span dir="ltr" className="tabular-nums text-success">
              {formatMarketingAmount(0, "USD", locale)}
            </span>
            <Check className="size-3.5 text-brand" aria-hidden />
            <span className="text-brand">{t("balanced")}</span>
          </dd>
        </div>
      </dl>
    </VisualFrame>
  );
}

export async function SendVisual(): Promise<React.JSX.Element> {
  const locale = await getLocale();
  return (
    <VisualFrame>
      <div className="flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-medium">
          A
        </span>
        <span aria-hidden className="min-w-0 flex-1 border-t border-dashed border-border" />
        <span
          dir="ltr"
          className="shrink-0 rounded-full border border-brand/20 bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand tabular-nums"
        >
          {formatMarketingAmount(25, "USD", locale)}
        </span>
        <span aria-hidden className="min-w-0 flex-1 border-t border-dashed border-border" />
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-medium">
          B
        </span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
        <span dir="ltr">alice@trustpay.test</span>
        <span dir="ltr">@bob</span>
      </div>
    </VisualFrame>
  );
}

export async function LinkVisual(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing.features");
  const locale = await getLocale();
  return (
    <VisualFrame>
      <div dir="ltr" className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <Link2 className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate font-mono">trustpay.app/pay/tp_7f3a</span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <p dir="ltr" className="text-lg font-semibold tabular-nums">
          {formatMarketingAmount(64, "USD", locale)}
        </p>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand/20 bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
          <Check className="size-3" aria-hidden />
          {t("paid")}
        </span>
      </div>
    </VisualFrame>
  );
}

export async function MerchantVisual(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing.features");
  const locale = await getLocale();
  return (
    <VisualFrame>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="flex min-w-0 items-center gap-2 font-medium">
          <Store className="size-3.5 shrink-0 text-brand" aria-hidden />
          <span className="truncate">Meridian Store</span>
        </span>
        <span dir="ltr" className="shrink-0 tabular-nums">
          {formatMarketingAmount(64, "USD", locale)}
        </span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-2.5 text-xs">
        <span className="text-muted-foreground">{t("payout")}</span>
        <span className="flex items-center gap-1 font-medium text-success">
          <ArrowUpRight className="size-3.5" aria-hidden />
          <span dir="ltr" className="tabular-nums">
            {formatMarketingAmount(62.4, "USD", locale)}
          </span>
        </span>
      </div>
    </VisualFrame>
  );
}

export async function DisputesVisual(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing.features");
  const rows = [
    { label: t("caseReview"), icon: Scale, tone: "bg-warning/10 text-warning" },
    { label: t("riskTriggered"), icon: ShieldAlert, tone: "bg-destructive/10 text-destructive" },
    { label: t("refundIssued"), icon: RotateCcw, tone: "bg-brand-soft text-brand" },
  ];
  return (
    <VisualFrame>
      <ul className="space-y-2">
        {rows.map(({ label, icon: Icon, tone }) => (
          <li key={label} className="flex items-center gap-2.5 text-xs">
            <span className={`grid size-6 shrink-0 place-items-center rounded-full ${tone}`}>
              <Icon className="size-3.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </li>
        ))}
      </ul>
    </VisualFrame>
  );
}
