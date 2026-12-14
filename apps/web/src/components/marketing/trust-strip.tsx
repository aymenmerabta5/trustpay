import type * as React from "react";
import { getTranslations } from "next-intl/server";

export async function MarketingTrustStrip(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing.trust");
  const items = [
    { title: t("balancesTitle"), description: t("balancesDescription") },
    { title: t("currenciesTitle"), description: t("currenciesDescription") },
    { title: t("ledgerTitle"), description: t("ledgerDescription") },
    { title: t("sandboxTitle"), description: t("sandboxDescription") },
  ];
  return (
    <section aria-label={t("balancesTitle")} className="border-y border-border py-6 sm:py-7">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 sm:gap-x-8">
        {items.map(({ title, description }) => (
          <div key={title} className="min-w-0">
            <dt className="text-sm font-medium">{title}</dt>
            <dd className="mt-0.5 text-xs leading-5 text-muted-foreground">{description}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
