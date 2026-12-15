import type * as React from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowDownLeft, ArrowUpRight, Check, QrCode, ShieldCheck, Wallet } from "lucide-react";
import { formatMarketingAmount } from "./format";
import { WalletActivity } from "./wallet-activity";

const balances = [
  { currency: "DZD", value: 4280.65 },
  { currency: "USD", value: 2150 },
  { currency: "EUR", value: 1940.2 },
] as const;

export async function WalletPreview(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing.walletPreview");
  const locale = await getLocale();
  return (
    <div className="relative mx-auto w-full max-w-[500px]">
      <div
        aria-hidden
        className="absolute inset-x-8 -top-3 hidden h-24 rounded-t-2xl border border-border bg-card/60 sm:block"
      />
      <div
        aria-hidden
        className="absolute inset-x-4 -top-1.5 hidden h-24 rounded-t-2xl border border-border bg-card sm:block"
      />
      <figure className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-popover motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:fill-mode-both motion-safe:duration-700">
        <figcaption className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
              <Wallet className="size-4" aria-hidden />
            </span>
            <span className="truncate text-sm font-medium">{t("title")}</span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand/20 bg-brand-soft px-2 py-0.5 text-[11px] font-medium leading-5 text-brand">
            <ShieldCheck className="size-3" aria-hidden />
            {t("simulated")}
          </span>
        </figcaption>

        <div className="px-5 pt-5 sm:px-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-xs text-muted-foreground">{t("available")}</p>
            <p className="text-xs font-medium text-brand">
              <span dir="ltr">+ {formatMarketingAmount(212.4, "DZD", locale)}</span>{" "}
              {t("thisMonth")}
            </p>
          </div>
          <p
            dir="ltr"
            className="mt-1 text-[2rem] font-semibold leading-tight tracking-tight tabular-nums sm:text-[2.5rem]"
          >
            {formatMarketingAmount(balances[0].value, balances[0].currency, locale)}
          </p>

          <dl className="mt-4 grid grid-cols-3 gap-2">
            {balances.map((balance) => (
              <div
                key={balance.currency}
                className="min-w-0 rounded-lg border border-border bg-background/70 px-2.5 py-2"
              >
                <dt className="text-[11px] text-muted-foreground">{balance.currency}</dt>
                <dd className="mt-0.5 truncate text-xs font-medium tabular-nums">
                  {formatMarketingAmount(balance.value, balance.currency, locale)}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              { label: t("send"), icon: ArrowUpRight },
              { label: t("request"), icon: ArrowDownLeft },
              { label: t("pay"), icon: QrCode },
            ].map(({ label, icon: Icon }) => (
              <div
                key={label}
                className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-background/70 px-2 py-2.5 text-xs font-medium"
              >
                <Icon className="size-4 text-brand" aria-hidden />
                {label}
              </div>
            ))}
          </div>
        </div>

        <WalletActivity />
      </figure>

      <div className="absolute -bottom-5 end-6 hidden items-center gap-2.5 rounded-full border border-border bg-card px-4 py-2 shadow-popover motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:fill-mode-both motion-safe:delay-300 motion-safe:duration-500 sm:flex">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
          <Check className="size-3.5" aria-hidden />
        </span>
        <div>
          <p className="text-[11px] leading-4 text-muted-foreground">{t("linkPaid")}</p>
          <p dir="ltr" className="text-sm font-semibold leading-5 tabular-nums">
            + {formatMarketingAmount(64, "DZD", locale)}
          </p>
        </div>
      </div>
    </div>
  );
}
