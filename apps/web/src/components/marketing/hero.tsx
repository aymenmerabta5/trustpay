import type * as React from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WalletPreview } from "./wallet-preview";

export async function MarketingHero(): Promise<React.JSX.Element> {
  const t = await getTranslations("trustpay.marketing");
  return (
    <section className="grid items-center gap-12 pb-14 pt-10 sm:pt-14 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14 lg:pb-20 lg:pt-20">
      <div className="flex min-w-0 flex-col items-start">
        <p className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-xs font-medium text-brand">
          <span aria-hidden className="size-1.5 rounded-full bg-brand" />
          {t("heroEyebrow")}
        </p>
        <h1 className="mt-6 max-w-[15ch] text-[2.75rem] font-semibold leading-[1.02] tracking-[-0.04em] text-balance sm:text-6xl lg:text-[4.25rem]">
          {t("heroTitle")}
        </h1>
        <p className="mt-6 max-w-[52ch] text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          {t("heroDescription")}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button size="lg" render={<Link href="/auth/sign-up" />} nativeButton={false}>
            {t("heroPrimaryCta")}
            <ArrowRight className="rtl:rotate-180" data-icon="inline-end" aria-hidden />
          </Button>
          <Button
            size="lg"
            variant="outline"
            render={<Link href="#how-it-works" />}
            nativeButton={false}
          >
            {t("heroSecondaryCta")}
          </Button>
        </div>
        <p className="mt-5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5 shrink-0 text-brand" aria-hidden />
          {t("heroNote")}
        </p>
      </div>
      <WalletPreview />
    </section>
  );
}
