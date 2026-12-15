"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Gauge, Scale, ShieldAlert } from "lucide-react";

export function OperationsCard(): React.JSX.Element {
  const t = useTranslations("dashboard");

  return (
    <section className="rounded-2xl border border-brand/20 bg-brand-soft/45 p-4 shadow-surface">
      <span className="flex size-8 items-center justify-center rounded-lg bg-card text-brand shadow-control">
        <Gauge className="size-4" aria-hidden />
      </span>
      <h2 className="mt-3 text-xs font-semibold tracking-[-0.005em] text-foreground">
        {t("home.side.adminTitle")}
      </h2>
      <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">
        {t("home.side.adminDescription")}
      </p>
      <Link
        href="/admin/metrics"
        className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-2.5 text-[10px] font-semibold text-brand-foreground transition-colors hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {t("home.side.adminCta")}
        <ArrowUpRight className="size-3" aria-hidden />
      </Link>
      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-brand/15 pt-2.5 text-[10px]">
        <Link
          href="/admin/fraud"
          className="inline-flex items-center gap-1.5 font-medium text-foreground/80 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ShieldAlert className="size-3 text-brand" aria-hidden />
          {t("home.side.fraud")}
        </Link>
        <Link
          href="/admin/disputes"
          className="inline-flex items-center gap-1.5 font-medium text-foreground/80 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Scale className="size-3 text-brand" aria-hidden />
          {t("home.side.disputes")}
        </Link>
      </div>
    </section>
  );
}
