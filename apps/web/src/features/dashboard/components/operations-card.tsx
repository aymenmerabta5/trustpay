"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Gauge, Scale, ShieldAlert, ShieldCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export function OperationsCard({ isAdmin }: { isAdmin: boolean }): React.JSX.Element {
  const t = useTranslations("dashboard");

  if (!isAdmin) {
    return (
      <section className="relative overflow-hidden rounded-xl border border-border bg-card p-6 shadow-surface">
        <div
          aria-hidden
          className="pointer-events-none absolute -end-12 -top-12 size-40 rounded-full bg-brand-soft/80 blur-3xl"
        />
        <span className="relative flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <ShieldCheck className="size-5" aria-hidden />
        </span>
        <h2 className="relative mt-5 text-lg font-semibold tracking-tight">
          {t("home.side.securityTitle")}
        </h2>
        <p className="relative mt-2 text-sm leading-6 text-muted-foreground">
          {t("home.side.securityDescription")}
        </p>
        <Link
          href="/settings"
          className={buttonVariants({ variant: "outline", size: "sm", className: "relative mt-5" })}
        >
          {t("home.side.securityCta")}
          <ArrowUpRight aria-hidden />
        </Link>
      </section>
    );
  }

  return (
    <section className="relative overflow-hidden rounded-xl border border-brand/25 bg-linear-to-br from-brand-soft via-card to-card p-6 shadow-surface">
      <span className="flex size-11 items-center justify-center rounded-xl bg-card text-brand ring-1 ring-brand/20">
        <Gauge className="size-5" aria-hidden />
      </span>
      <h2 className="mt-5 text-lg font-semibold tracking-tight">{t("home.side.adminTitle")}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {t("home.side.adminDescription")}
      </p>
      <Link href="/admin/metrics" className={buttonVariants({ size: "sm", className: "mt-5" })}>
        {t("home.side.adminCta")}
        <ArrowUpRight aria-hidden />
      </Link>
      <div className="mt-5 grid grid-cols-2 gap-2 border-t border-border/80 pt-4 text-sm">
        <Link
          href="/admin/fraud"
          className="inline-flex items-center gap-2 rounded-md px-1 py-1 font-medium text-foreground underline-offset-4 hover:text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ShieldAlert className="size-4 text-brand" aria-hidden />
          {t("home.side.fraud")}
        </Link>
        <Link
          href="/admin/disputes"
          className="inline-flex items-center gap-2 rounded-md px-1 py-1 font-medium text-foreground underline-offset-4 hover:text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Scale className="size-4 text-brand" aria-hidden />
          {t("home.side.disputes")}
        </Link>
      </div>
    </section>
  );
}
