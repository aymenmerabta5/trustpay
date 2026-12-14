"use client";

import type * as React from "react";
import Link from "next/link";
import { ArrowRight, Send, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { useTranslations } from "next-intl";

export function HomeHero({
  name,
  email,
  role,
  pending,
}: {
  name: string;
  email: string;
  role: string;
  pending: boolean;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const initials = (name || email || "U")
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <section className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-surface">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--brand-soft),transparent_58%)]"
      />
      <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="bg-brand-soft text-brand">
              {t("home.badge")}
            </Badge>
            <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              {t("home.kicker")}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <div
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-lg font-semibold text-brand ring-1 ring-brand/20"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
                {pending
                  ? t("desktop.checkingSession")
                  : t("home.welcome", { name: name || email || t("userFallback") })}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span className="truncate">{email}</span>
                <span aria-hidden className="text-border">
                  ·
                </span>
                <span>{role}</span>
              </p>
            </div>
          </div>
          <p className="max-w-[60ch] text-sm leading-6 text-muted-foreground">
            {t("home.description")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 lg:max-w-72 lg:justify-end">
          <Link href="/send" className={buttonVariants({ size: "lg" })}>
            <Send aria-hidden />
            {t("home.send")}
          </Link>
          <Link href="/request" className={buttonVariants({ variant: "outline", size: "lg" })}>
            <ArrowRight aria-hidden className="rtl:-scale-x-100" />
            {t("home.request")}
          </Link>
          <Link href="/wallet" className={buttonVariants({ variant: "ghost", size: "lg" })}>
            <Wallet aria-hidden />
            {t("home.wallet")}
          </Link>
        </div>
      </div>
    </section>
  );
}
