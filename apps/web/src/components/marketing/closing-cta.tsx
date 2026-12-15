import type * as React from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMarketingAmount } from "./format";

export async function MarketingClosingCta(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing");
  const locale = await getLocale();
  return (
    <section aria-labelledby="closing-title" className="pb-16 sm:pb-20 lg:pb-24">
      <div className="overflow-hidden rounded-2xl bg-brand text-brand-foreground">
        <div className="grid gap-10 p-7 sm:p-10 lg:grid-cols-[1.25fr_0.75fr] lg:items-center lg:gap-14 lg:p-12">
          <div>
            <h2
              id="closing-title"
              className="max-w-[16ch] text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl"
            >
              {t("closingTitle")}
            </h2>
            <p className="mt-4 max-w-[56ch] text-sm leading-6 text-brand-foreground sm:text-base sm:leading-7">
              {t("closingDescription")}
            </p>
            <div className="mt-7 flex flex-col items-start gap-2.5">
              <Button
                size="lg"
                className="border-transparent bg-background text-foreground hover:bg-background/90"
                render={<Link href="/auth/sign-up" />}
                nativeButton={false}
              >
                {t("closingCta")}
                <ArrowRight className="rtl:rotate-180" data-icon="inline-end" aria-hidden />
              </Button>
              <p className="text-xs text-brand-foreground">{t("closingNote")}</p>
            </div>
          </div>

          <div className="rounded-xl bg-card p-5 text-card-foreground shadow-surface sm:p-6">
            <p className="text-xs font-medium text-muted-foreground">{t("riskLabel")}</p>
            <p dir="ltr" className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">
              {formatMarketingAmount(0, "DZD", locale)}
            </p>
            <dl className="mt-5 space-y-2.5 border-t border-border pt-4 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{t("riskBalances")}</dt>
                <dd className="text-end font-medium">{t("riskCurrencies")}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{t("riskLedger")}</dt>
                <dd className="flex items-center gap-1 font-medium">
                  <Check className="size-3.5 text-brand" aria-hidden />
                  {t("riskLedgerValue")}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
