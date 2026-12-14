import type * as React from "react";
import { getTranslations } from "next-intl/server";

export async function MarketingHowItWorks(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing");
  const steps = [
    { title: t("steps.accountTitle"), description: t("steps.accountDescription") },
    { title: t("steps.fundTitle"), description: t("steps.fundDescription") },
    { title: t("steps.moveTitle"), description: t("steps.moveDescription") },
    { title: t("steps.recordTitle"), description: t("steps.recordDescription") },
  ];
  return (
    <section
      id="how-it-works"
      className="scroll-mt-24 border-t border-border py-16 sm:py-20 lg:py-24"
    >
      <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end md:gap-10">
        <h2 className="max-w-[18ch] text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl">
          {t("howTitle")}
        </h2>
        <p className="max-w-[46ch] text-sm leading-6 text-muted-foreground md:text-end">
          {t("howDescription")}
        </p>
      </div>

      <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        {steps.map((step, index) => (
          <li key={step.title} className="relative border-t border-border pt-6">
            <span className="absolute -top-3 start-0 grid size-6 place-items-center rounded-full border border-border bg-card text-[11px] font-medium tabular-nums text-muted-foreground">
              {index + 1}
            </span>
            <h3 className="mt-2 text-base font-semibold tracking-tight">{step.title}</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
