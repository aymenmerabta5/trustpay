"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";

/** Pointer to the dispute/refund flow. */
export function SafetyRefundSection(): React.JSX.Element {
  const t = useTranslations("settingsSafety");
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t("refundPath.title")}</h3>
      <p className="max-w-[70ch] text-xs text-muted-foreground">{t("refundPath.description")}</p>
      <Link
        href="/disputes"
        className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
      >
        {t("refundPath.action")}
      </Link>
    </section>
  );
}
