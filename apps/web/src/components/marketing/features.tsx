import type * as React from "react";
import { getTranslations } from "next-intl/server";
import {
  DisputesVisual,
  LinkVisual,
  MerchantVisual,
  SendVisual,
  WalletLedgerVisual,
} from "./feature-visuals";

export async function MarketingFeatures(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing");
  return (
    <section id="features" className="py-16 sm:py-20 lg:py-24">
      <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end md:gap-10">
        <h2 className="max-w-[18ch] text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl">
          {t("featuresTitle")}
        </h2>
        <p className="max-w-[46ch] text-sm leading-6 text-muted-foreground md:text-end">
          {t("featuresDescription")}
        </p>
      </div>

      <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-12">
        <article className="flex flex-col bg-card p-6 sm:p-7 lg:col-span-7">
          <h3 className="text-lg font-semibold tracking-tight">{t("features.walletTitle")}</h3>
          <p className="mt-2 max-w-[52ch] text-sm leading-6 text-muted-foreground">
            {t("features.walletDescription")}
          </p>
          <div className="mt-auto pt-6">
            <WalletLedgerVisual />
          </div>
        </article>

        <article className="flex flex-col bg-card p-6 sm:p-7 lg:col-span-5">
          <h3 className="text-lg font-semibold tracking-tight">{t("features.sendTitle")}</h3>
          <p className="mt-2 max-w-[46ch] text-sm leading-6 text-muted-foreground">
            {t("features.sendDescription")}
          </p>
          <div className="mt-auto pt-6">
            <SendVisual />
          </div>
        </article>

        <article className="flex flex-col bg-card p-6 sm:p-7 lg:col-span-4">
          <h3 className="text-lg font-semibold tracking-tight">{t("features.linksTitle")}</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {t("features.linksDescription")}
          </p>
          <div className="mt-auto pt-6">
            <LinkVisual />
          </div>
        </article>

        <article className="flex flex-col bg-card p-6 sm:p-7 lg:col-span-4">
          <h3 className="text-lg font-semibold tracking-tight">{t("features.merchantTitle")}</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {t("features.merchantDescription")}
          </p>
          <div className="mt-auto pt-6">
            <MerchantVisual />
          </div>
        </article>

        <article className="flex flex-col bg-card p-6 sm:p-7 lg:col-span-4">
          <h3 className="text-lg font-semibold tracking-tight">{t("features.disputesTitle")}</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {t("features.disputesDescription")}
          </p>
          <div className="mt-auto pt-6">
            <DisputesVisual />
          </div>
        </article>
      </div>

      <div className="mt-6 flex flex-col gap-1 border-t border-border pt-5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-8">
        <h3 className="shrink-0 text-sm font-medium">{t("alsoTitle")}</h3>
        <p className="max-w-[70ch] text-sm leading-6 text-muted-foreground sm:text-end">
          {t("alsoBody")}
        </p>
      </div>
    </section>
  );
}
